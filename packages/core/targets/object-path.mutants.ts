// Mutation check for the Exorcist itself: every injected bug in a copy of the revived build must be caught.
// Usage: pnpm --filter @lazarus/core exec tsx targets/object-path.mutants.ts [numRuns]
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { exorcise } from '../src/exorcist';
import config from './object-path.config';

const revived = resolve(import.meta.dirname, '../../../.lazarus/work/object-path/revived');
const numRuns = Number(process.argv[2] ?? 400);

const mutants: { name: string; from: string; to: string }[] = [
  { name: 'getKey treats any numeric prefix as int', from: 'if (intKey.toString() === key) {', to: 'if (!isNaN(intKey)) {' },
  { name: 'set creates object instead of array', from: 'if (typeof path[1] === "number") {', to: 'if (typeof path[1] !== "number") {' },
  { name: 'has allows index == length', from: 'isArray(obj) && j < obj.length', to: 'isArray(obj) && j <= obj.length' },
  { name: 'empty resets string to null', from: 'return objectPath.set(obj, path, "");', to: 'return objectPath.set(obj, path, null);' },
  { name: 'coalesce skips null', from: '(value = objectPath.get(obj, paths[i])) !== void 0', to: '(value = objectPath.get(obj, paths[i])) != null' },
  { name: 'del leaves a hole instead of splicing', from: 'obj.splice(currentPath, 1);', to: 'delete obj[currentPath];' },
  { name: 'inherited-mode guard forgets __proto__', from: 'currentPath === "__proto__" || currentPath === "prototype"', to: 'currentPath === "prototype"' },
];

let killed = 0;
const rows: string[] = [];
for (const m of mutants) {
  const dir = mkdtempSync(join(tmpdir(), 'lz-mutant-'));
  cpSync(revived, dir, { recursive: true, filter: (p) => !p.includes('node_modules') && !p.includes('/.git') });
  const file = join(dir, 'dist/index.cjs');
  const src = readFileSync(file, 'utf8');
  if (!src.includes(m.from)) throw new Error(`mutation site not found: ${m.name}`);
  writeFileSync(file, src.replace(m.from, m.to));
  const r = await exorcise({ ...config, numRuns, revived: { entry: dir, readRoot: dir } });
  const caught = r.verdict === 'diverged';
  if (caught) killed++;
  const first = r.functions.find((f) => f.counterexample);
  rows.push(`${caught ? 'KILLED  ' : 'SURVIVED'} ${m.name} (${r.counts.undeclaredDivergences} divergences, first in ${first?.name ?? '-'})`);
  console.log(rows.at(-1));
}
console.log(`\nmutation score: ${killed}/${mutants.length}`);
process.exitCode = killed === mutants.length ? 0 : 1;
