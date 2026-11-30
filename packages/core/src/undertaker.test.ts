import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { assertBranch, assertRepo, buildFromConclusion, pickRunForSha, requireApproval, toConclusion, type GhRun } from './undertaker';
import type { RunLog } from './schemas';

const base = { schema: 1, id: 'r', pkg: 'p', originalVersion: '1', revivedVersion: '2', startedAt: 't', events: [], autopsy: {} as never } as RunLog;
const exo = (verdict: 'equivalent' | 'diverged' | 'inconclusive', undeclared: number) =>
  ({ seed: 1, verdict, totalRuns: 1, counts: { equivalentInputs: 1 - undeclared, declaredDivergences: 0, undeclaredDivergences: undeclared }, functions: [] }) as never;

describe('requireApproval', () => {
  it('passes only with an equivalent verdict, zero undeclared, and a human approval for this package', () => {
    fc.assert(fc.property(fc.constantFrom('equivalent', 'diverged', 'inconclusive'), fc.nat(1), fc.boolean(), fc.constantFrom('p', 'other'), (verdict, undeclared, approved, confirmed) => {
      const log = { ...base, exorcism: exo(verdict, undeclared), ...(approved ? { approval: { by: 'me', at: 't', confirmedPkg: confirmed } } : {}) } as RunLog;
      let ok = true;
      try { requireApproval(log); } catch { ok = false; }
      return ok === (verdict === 'equivalent' && undeclared === 0 && approved && confirmed === 'p');
    }));
  });
  it('refuses a run without any exorcism', () => expect(() => requireApproval(base)).toThrow(/not proven/));
});

describe('CI helpers', () => {
  it('only success is passing; every other conclusion is failing', () => {
    expect(buildFromConclusion(toConclusion('success'))).toBe('passing');
    fc.assert(fc.property(fc.oneof(fc.constant(null), fc.constant(undefined), fc.string().filter((s) => s !== 'success')), (c) => buildFromConclusion(toConclusion(c)) === 'failing'));
  });
  it('picks the newest completed run for exactly the given commit, ignoring other commits and unfinished runs', () => {
    const r = (id: number, sha: string, status = 'completed'): GhRun => ({ databaseId: id, status, conclusion: 'success', url: `u${id}`, headSha: sha });
    expect(pickRunForSha([r(1, 'a'), r(3, 'a'), r(4, 'b'), r(5, 'a', 'in_progress')], 'a')?.databaseId).toBe(3);
    expect(pickRunForSha([r(4, 'b')], 'a')).toBeUndefined();
  });
  it('validates repo and branch names so nothing odd reaches gh', () => {
    expect(assertRepo('Muhammad-Tayyab-Bhutto/object-path')).toBeTruthy();
    for (const bad of ['a', 'a/b/c', 'a/b;rm -rf', '../x/y', '-x/y', 'a/b c']) expect(() => assertRepo(bad), bad).toThrow();
    expect(assertBranch('lazarus/object-path-resurrection')).toBeTruthy();
    for (const bad of ['a..b', 'x;y', 'a b', '']) expect(() => assertBranch(bad), bad).toThrow();
  });
});
