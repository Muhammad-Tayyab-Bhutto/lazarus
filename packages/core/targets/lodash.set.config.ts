// Exorcist harness for lodash.set 4.3.2 (original) vs the Surgeon's patched copy.
// The patch is LAZARUS's own: no fixed lodash.set has been released upstream. The divergence contract below is the
// ONLY behavior change allowed: paths that traverse __proto__, constructor or prototype must stop at that key
// (intermediates created, nothing assigned), mirroring the fix lodash applied to its monolith in 4.17.19.
import fc from 'fast-check';
import { resolve } from 'node:path';
import type { DivergenceContract, ExorciseOptions, FunctionSpec } from '../src/exorcist';
import { benignPath, withContract } from '../src/exorcist';

const ROOT = resolve(import.meta.dirname, '../../..');
const original = resolve(ROOT, '.lazarus/work/lodash.set/original/package');
const revived = resolve(ROOT, '.lazarus/work/lodash.set/revived');

export const contract: DivergenceContract = {
  id: 'CVE-2020-8203',
  description: 'Prototype pollution: set(obj, "__proto__.x", v), set(obj, "constructor.prototype.x", v) and similar paths write to shared built-in prototypes.',
  fn: 'default',
  predicate: { kind: 'path-contains', arg: 1, segments: ['__proto__', 'constructor', 'prototype'] },
  expected: {
    reference: 'set-stop-at-unsafe-key',
    invariants: ['no-prototype-pollution'],
    description: 'The path is walked and intermediate objects are created up to the first unsafe key; nothing is assigned at or after it, and Object.prototype is never modified.',
  },
};

const KEYS = ['a', 'b', 'c', '0', '1', '2', '01', 'length', 'toString'];
const leaf = fc.oneof(fc.integer({ min: -3, max: 3 }), fc.string({ maxLength: 3 }), fc.boolean(), fc.constant(null), fc.constant(undefined), fc.constant(NaN), fc.constant(''));
type Tree = unknown;
const tree: fc.Arbitrary<Tree> = fc.letrec<{ node: Tree; own: Tree; sparse: Tree }>((tie) => ({
  node: fc.oneof({ depthSize: 'small', withCrossShrink: true },
    { weight: 3, arbitrary: leaf }, { weight: 3, arbitrary: fc.array(tie('node'), { maxLength: 3 }) },
    { weight: 4, arbitrary: tie('own') }, { weight: 1, arbitrary: tie('sparse') }),
  own: fc.dictionary(fc.constantFrom(...KEYS), tie('node'), { maxKeys: 3 }),
  sparse: fc.tuple(fc.integer({ min: 1, max: 4 }), fc.array(tie('node'), { maxLength: 2 })).map(([len, items]) => {
    const a = new Array(len); items.forEach((v, i) => { a[i * 2 % len] = v; }); return a;
  }),
})).node;
const obj = fc.oneof({ weight: 8, arbitrary: tree }, { weight: 1, arbitrary: fc.constantFrom(null, undefined, 0, 'str', 42, true) });
const value = fc.oneof(leaf, fc.array(leaf, { maxLength: 2 }), fc.dictionary(fc.constantFrom('a', 'b'), leaf, { maxKeys: 2 }));

// Paths that already exist in the object, so assignments actually traverse real structure (see object-path config).
function existingPaths(o: unknown, prefix: string[] = [], out: string[][] = [], depth = 0): string[][] {
  if (o === null || typeof o !== 'object' || depth > 3) return out;
  for (const k of Object.keys(o)) { out.push([...prefix, k]); existingPaths((o as Record<string, unknown>)[k], [...prefix, k], out, depth + 1); }
  return out.slice(0, 40);
}
const odd = fc.constantFrom('', [], undefined, null, 0, NaN, true, {}, 3.5, 'a..b', '.a', 'a.', [undefined], [null], [[]]);
const pathFor = (o: unknown): fc.Arbitrary<unknown> => {
  const known = existingPaths(o);
  const fromKnown = known.length === 0 ? benignPath(contract) : fc.constantFrom(...known).chain((segs) => fc.oneof(fc.constant(segs.join('.')), fc.constant(segs), fc.constant(segs.map((k) => /^(0|[1-9]\d*)$/.test(k) ? Number(k) : k))));
  return fc.oneof({ weight: 3, arbitrary: fromKnown }, { weight: 2, arbitrary: benignPath(contract) }, { weight: 1, arbitrary: odd });
};

const base: fc.Arbitrary<unknown[]> = obj.chain((o) => fc.tuple(fc.constant(o), pathFor(o), value));
// Attack inputs: existing structure plus an unsafe segment, in dotted, bracket, quoted-bracket and array form.
const args = withContract(contract, base, (attack) => fc.tuple(obj, fc.constant(attack), value) as fc.Arbitrary<unknown[]>);

const functions: FunctionSpec[] = [{ name: 'default', args }];

const config: Omit<ExorciseOptions, 'numRuns'> & { numRuns: number } = {
  original: { entry: original, readRoot: original },
  revived: { entry: revived, readRoot: revived },
  functions,
  contract,
  seed: 20261201,
  numRuns: 20000,
};
export default config;
