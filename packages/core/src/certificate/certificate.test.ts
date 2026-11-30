import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { buildCertificate } from './certificate';
import type { AutopsyReport, ExorcismResult, RunLog } from '../schemas';

const f = <T>(value: T) => ({ ok: true as const, value });
const sev = fc.constantFrom('LOW', 'MODERATE', 'HIGH', 'CRITICAL') as fc.Arbitrary<'LOW'>;
const autopsy = (cves: string[]): AutopsyReport => ({
  pkg: 'p', generatedAt: '2026-01-01T00:00:00.000Z', lastCommit: f('2020-01-01'), lastPublish: f('2020-01-01'), latestVersion: f('1.0.0'),
  deprecated: f(false), archived: f(false), ciStatus: f('none'), weeklyDownloads: f(1), dependencies: f([]),
  cves: f(cves.map((id) => ({ id, severity: 'HIGH' as const, summary: '' }))), vitals: { score: 30, breakdown: {} }, causeOfDeath: 'abandoned', evidence: [],
});
const exo = (over: Partial<ExorcismResult> = {}): ExorcismResult => ({
  seed: 7, verdict: 'equivalent', totalRuns: 10, counts: { equivalentInputs: 8, declaredDivergences: 2, undeclaredDivergences: 0 },
  functions: [{ name: 'a', status: 'pass', numRuns: 10, equivalentInputs: 8, declaredDivergences: 2, undeclaredDivergences: 0 }, { name: 'b', status: 'skipped', numRuns: 0, equivalentInputs: 0, declaredDivergences: 0, undeclaredDivergences: 0, skipReason: 'x' }],
  ...over,
});
const log = (cves: string[], exorcism?: ExorcismResult): RunLog => ({ schema: 1, id: 'r', pkg: 'p', originalVersion: '1.0.0', revivedVersion: '1.1.0', startedAt: 't', events: [], autopsy: autopsy(cves), ...(exorcism ? { exorcism } : {}) });
const input = { afterVitals: 90, build: { before: 'unknown' as const, after: 'passing' as const } };

describe('buildCertificate', () => {
  it('refuses without an exorcism, or when diverged or inconclusive', () => {
    expect(() => buildCertificate(log([]), input)).toThrow(/no exorcism/);
    for (const verdict of ['diverged', 'inconclusive'] as const)
      expect(() => buildCertificate(log([], exo({ verdict })), input)).toThrow(/verdict/);
  });

  it('refuses when any undeclared divergence exists even if the verdict field says equivalent', () => {
    const bad = exo({ counts: { equivalentInputs: 9, declaredDivergences: 0, undeclaredDivergences: 1 } });
    expect(() => buildCertificate(log([], bad), input)).toThrow(/undeclared/);
  });

  it('copies the three counts and tested/skipped functions; publish is always "available-after-approval"', () => {
    const c = buildCertificate(log(['CVE-1'], exo()), { ...input, afterCves: [] });
    expect(c.equivalence).toMatchObject({ equivalentInputs: 8, declaredDivergences: 2, undeclaredDivergences: 0, functionsTested: 1, functionsSkipped: 1, totalRuns: 10 });
    expect(c.publish).toEqual({ target: 'npm', status: 'available-after-approval' });
    expect(c.approved).toBe(false);
  });

  it('cvesClosed is always a subset of before.cves and disjoint from after.cves', () => {
    fc.assert(fc.property(fc.uniqueArray(fc.stringMatching(/^CVE-\d{4}-\d{1,5}$/), { maxLength: 6 }), fc.uniqueArray(fc.stringMatching(/^CVE-\d{4}-\d{1,5}$/), { maxLength: 6 }), (before, after) => {
      const c = buildCertificate(log(before, exo()), { ...input, afterCves: after });
      return c.cvesClosed.every((id) => c.before.cves.includes(id)) && c.cvesClosed.every((id) => !c.after.cves.includes(id))
        && c.cvesClosed.length === before.filter((id) => !after.includes(id)).length;
    }));
  });

  it('never issues a certificate for any non-equivalent or non-zero-undeclared result (property)', () => {
    fc.assert(fc.property(fc.constantFrom('equivalent', 'diverged', 'inconclusive'), fc.nat(5), (verdict, undeclared) => {
      const total = 10;
      const r = exo({ verdict, totalRuns: total, counts: { equivalentInputs: total - undeclared, declaredDivergences: 0, undeclaredDivergences: undeclared } });
      let issued = true;
      try { buildCertificate(log([], r), input); } catch { issued = false; }
      return issued === (verdict === 'equivalent' && undeclared === 0);
    }));
  });

  it('clamps projected vitals into 0..100', () => {
    fc.assert(fc.property(fc.double({ noNaN: true, min: -1e6, max: 1e6 }), (v) => {
      const c = buildCertificate(log([], exo()), { ...input, afterVitals: v });
      return c.after.vitals >= 0 && c.after.vitals <= 100;
    }));
  });

  describe('patch provenance when a divergence contract exists', () => {
    const contract = { id: 'CVE-2020-8203', description: 'x', fn: 'default', predicate: { kind: 'path-contains' as const, arg: 1, segments: ['__proto__'] }, expected: { reference: 'r', invariants: ['no-prototype-pollution' as const], description: 'd' } };
    const withContract = () => log([], exo({ contract }));
    const patch = { author: 'lazarus' as const, upstreamRelease: false as const, cve: 'CVE-2020-8203', statement: 'This patch was written by LAZARUS, not released upstream.' };
    it('refuses when the contract was declared but no attack was ever blocked', () => {
      const none = exo({ contract, counts: { equivalentInputs: 10, declaredDivergences: 0, undeclaredDivergences: 0 } });
      expect(() => buildCertificate(log([], none), { ...input, patch })).toThrow(/no blocked attack/);
    });
    it('refuses to certify without a patch statement', () => expect(() => buildCertificate(withContract(), input)).toThrow(/who wrote the patch/));
    it('refuses a patch that cites a different CVE', () => expect(() => buildCertificate(withContract(), { ...input, patch: { ...patch, cve: 'CVE-1' } })).toThrow(/cites/));
    it('carries the statement into the certificate', () => {
      const c = buildCertificate(withContract(), { ...input, patch });
      expect(c.patch).toEqual(patch);
      expect(c.patch?.upstreamRelease).toBe(false);
    });
    it('needs no patch statement when there is no contract', () => expect(buildCertificate(log([], exo()), input).patch).toBeUndefined());
  });
});
