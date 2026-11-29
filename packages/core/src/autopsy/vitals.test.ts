import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { computeVitals, type VitalsInput } from './vitals';

const NOW = new Date('2026-11-29T00:00:00Z');
const ok = <T>(value: T) => ({ ok: true as const, value });
const base: VitalsInput = {
  lastCommit: ok('2026-11-01T00:00:00Z'),
  lastPublish: ok('2026-11-01T00:00:00Z'),
  deprecated: ok(false),
  archived: ok(false),
  ciStatus: ok('passing'),
  dependencies: ok([]),
  cves: ok([]),
};
const sev = fc.constantFrom('LOW', 'MODERATE', 'HIGH', 'CRITICAL', 'UNKNOWN' as const) as fc.Arbitrary<'LOW'>;
const cve = fc.record({ id: fc.string(), severity: sev, summary: fc.string() });
const date = fc.date({ min: new Date('2005-01-01'), max: NOW, noInvalidDate: true });
const fieldOf = <T>(a: fc.Arbitrary<T>) => fc.oneof(a.map(ok), fc.string().map((reason) => ({ ok: false as const, reason })));

const inputArb: fc.Arbitrary<VitalsInput> = fc.record({
  lastCommit: fieldOf(date.map((d) => d.toISOString())),
  lastPublish: fieldOf(date.map((d) => d.toISOString())),
  deprecated: fieldOf(fc.boolean()),
  archived: fieldOf(fc.boolean()),
  ciStatus: fieldOf(fc.constantFrom('passing', 'failing', 'none') as fc.Arbitrary<'passing'>),
  dependencies: fieldOf(fc.array(fc.record({ name: fc.string(), declared: fc.string(), latest: fc.string(), majorsBehind: fc.nat(10) }), { maxLength: 10 })),
  cves: fieldOf(fc.array(cve, { maxLength: 10 })),
});

describe('computeVitals', () => {
  it('healthy package is alive', () => {
    const r = computeVitals(base, NOW);
    expect(r.vitals.score).toBeGreaterThanOrEqual(95);
    expect(r.causeOfDeath).toBe('alive');
  });

  it('a long-dead deprecated archived package scores below 30', () => {
    const r = computeVitals(
      { ...base, lastPublish: ok('2018-04-09T00:00:00Z'), lastCommit: ok('2019-03-14T00:00:00Z'), deprecated: ok(true), archived: ok(true) },
      NOW,
    );
    expect(r.vitals.score).toBeLessThan(30);
    expect(r.causeOfDeath).toBe('abandoned');
  });

  it('is vulnerable when CVEs dominate', () => {
    const r = computeVitals({ ...base, cves: ok([{ id: 'a', severity: 'CRITICAL', summary: '' }, { id: 'b', severity: 'CRITICAL', summary: '' }]), deprecated: ok(true), archived: ok(true), lastPublish: ok('2025-11-01T00:00:00Z') }, NOW);
    expect(r.causeOfDeath).toBe('vulnerable');
  });

  it('unavailable data costs nothing and is reported', () => {
    const r = computeVitals({ ...base, cves: { ok: false, reason: 'down' } }, NOW);
    expect(r.evidence).toContain('Vulnerability data unknown');
    expect(r.vitals.score).toBe(computeVitals(base, NOW).vitals.score);
  });

  it('score is always an integer in 0..100', () => {
    fc.assert(fc.property(inputArb, (i) => {
      const s = computeVitals(i, NOW).vitals.score;
      return Number.isInteger(s) && s >= 0 && s <= 100;
    }));
  });

  it('is deterministic', () => {
    fc.assert(fc.property(inputArb, (i) => JSON.stringify(computeVitals(i, NOW)) === JSON.stringify(computeVitals(i, NOW))));
  });

  it('a staler publish date never raises the score', () => {
    fc.assert(fc.property(inputArb, date, date, (i, d1, d2) => {
      const [older, newer] = d1 < d2 ? [d1, d2] : [d2, d1];
      const a = computeVitals({ ...i, lastPublish: ok(older.toISOString()) }, NOW).vitals.score;
      const b = computeVitals({ ...i, lastPublish: ok(newer.toISOString()) }, NOW).vitals.score;
      return a <= b;
    }));
  });

  it('a staler commit date never raises the score', () => {
    fc.assert(fc.property(inputArb, date, date, (i, d1, d2) => {
      const [older, newer] = d1 < d2 ? [d1, d2] : [d2, d1];
      return computeVitals({ ...i, lastCommit: ok(older.toISOString()) }, NOW).vitals.score <= computeVitals({ ...i, lastCommit: ok(newer.toISOString()) }, NOW).vitals.score;
    }));
  });

  it('adding a CVE never raises the score', () => {
    fc.assert(fc.property(inputArb, cve, (i, extra) => {
      const existing = i.cves.ok ? i.cves.value : [];
      const before = computeVitals({ ...i, cves: ok(existing) }, NOW).vitals.score;
      const after = computeVitals({ ...i, cves: ok([...existing, extra]) }, NOW).vitals.score;
      return after <= before;
    }));
  });
});
