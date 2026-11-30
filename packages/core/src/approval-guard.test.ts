import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const SCRIPT = resolve(import.meta.dirname, '../../../scripts/require-approval.mjs');

function guard(command: string, log?: object) {
  const cwd = mkdtempSync(join(tmpdir(), 'lz-guard-'));
  mkdirSync(join(cwd, 'runs', 'x'), { recursive: true });
  if (log) writeFileSync(join(cwd, 'runs', 'x', 'r.json'), JSON.stringify(log));
  // cwd is deliberately NOT the root: Crew bots run elsewhere, the guard must find runs/ via LAZARUS_ROOT.
  const r = spawnSync('node', [SCRIPT], { cwd: tmpdir(), env: { ...process.env, LAZARUS_ROOT: cwd }, input: JSON.stringify({ tool_input: { command } }), encoding: 'utf8' });
  return { code: r.status, err: r.stderr };
}
const exo = (undeclared: number, verdict = 'equivalent') => ({ verdict, counts: { undeclaredDivergences: undeclared } });

describe('Undertaker approval guard (PreToolUse hook)', () => {
  it('ignores commands that are not gated', () => expect(guard('ls -la').code).toBe(0));
  it('gates gh repo create (the lodash.set ending) the same way', () => {
    expect(guard('gh repo create me/lodash.set --public --source . --push', { pkg: 'x', exorcism: exo(0) }).code).toBe(2);
    expect(guard('gh repo create me/lodash.set --public', { pkg: 'x', exorcism: exo(0), approval: { by: 'me', confirmedPkg: 'x' } }).code).toBe(0);
  });
  it('blocks gh repo fork without approval', () => {
    const r = guard('gh repo fork a/b --clone=false', { pkg: 'x', exorcism: exo(0) });
    expect(r.code).toBe(2);
    expect(r.err).toMatch(/no human approval/);
  });
  it('blocks push when the verdict is not equivalent even if approved', () => {
    expect(guard('git push origin main', { pkg: 'x', exorcism: exo(2, 'diverged'), approval: { by: 'me', confirmedPkg: 'x' } }).code).toBe(2);
    expect(guard('git push origin main', { pkg: 'x', exorcism: exo(1), approval: { by: 'me', confirmedPkg: 'x' } }).code).toBe(2);
  });
  it('blocks approval that confirmed a different package', () =>
    expect(guard('gh pr create --draft', { pkg: 'x', exorcism: exo(0), approval: { by: 'me', confirmedPkg: 'y' } }).code).toBe(2));
  it('allows gated commands only with equivalence and a matching human approval', () =>
    expect(guard('gh repo fork a/b', { pkg: 'x', exorcism: exo(0), approval: { by: 'me', confirmedPkg: 'x' } }).code).toBe(0));
  it('never allows npm publish, merge or force push, even with approval', () => {
    const ok = { pkg: 'x', exorcism: exo(0), approval: { by: 'me', confirmedPkg: 'x' } };
    for (const c of ['npm publish', 'npm publish --access public', 'gh pr merge 1', 'git push --force origin x', 'npm dist-tag add x@1 latest'])
      expect(guard(c, ok).code, c).toBe(2);
  });
});
