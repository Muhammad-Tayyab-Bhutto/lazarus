import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { runLogSchema, certificateSchema, type RunLog, type AutopsyReport } from './schemas';

const iso = fc.date({ min: new Date('2000-01-01'), max: new Date('2030-01-01'), noInvalidDate: true }).map((d) => d.toISOString());
const field = <T>(a: fc.Arbitrary<T>) =>
  fc.oneof(
    a.map((value) => ({ ok: true as const, value })),
    fc.string().map((reason) => ({ ok: false as const, reason })),
  );

const autopsyArb: fc.Arbitrary<AutopsyReport> = fc.record({
  pkg: fc.string({ minLength: 1 }),
  generatedAt: iso,
  lastCommit: field(iso),
  lastPublish: field(iso),
  latestVersion: field(fc.string()),
  deprecated: field(fc.boolean()),
  archived: field(fc.boolean()),
  ciStatus: field(fc.constantFrom('passing', 'failing', 'none') as fc.Arbitrary<'passing' | 'failing' | 'none'>),
  weeklyDownloads: field(fc.nat()),
  dependencies: field(
    fc.array(fc.record({ name: fc.string(), declared: fc.string(), latest: fc.string(), majorsBehind: fc.nat(20) })),
  ),
  cves: field(
    fc.array(
      fc.record({
        id: fc.string(),
        severity: fc.constantFrom('LOW', 'MODERATE', 'HIGH', 'CRITICAL', 'UNKNOWN') as fc.Arbitrary<'LOW'>,
        summary: fc.string(),
      }),
    ),
  ),
  vitals: fc.record({ score: fc.double({ min: 0, max: 100, noNaN: true }), breakdown: fc.dictionary(fc.string(), fc.double({ noNaN: true, noDefaultInfinity: true })) }),
  causeOfDeath: fc.constantFrom('abandoned', 'deprecated', 'vulnerable', 'build-broken', 'stale-deps', 'alive') as fc.Arbitrary<'alive'>,
  evidence: fc.array(fc.string()),
});

const runLogArb: fc.Arbitrary<RunLog> = fc.record({
  schema: fc.constant(1 as const),
  id: fc.string({ minLength: 1 }),
  pkg: fc.string({ minLength: 1 }),
  originalVersion: fc.string(),
  revivedVersion: fc.string(),
  startedAt: iso,
  events: fc.array(
    fc.record({
      ts: iso,
      bot: fc.constantFrom('coroner', 'medium', 'surgeon', 'exorcist', 'undertaker') as fc.Arbitrary<'coroner'>,
      action: fc.string(),
      status: fc.constantFrom('started', 'ok', 'failed', 'skipped', 'awaiting-approval') as fc.Arbitrary<'ok'>,
      summary: fc.string(),
    }),
  ),
  autopsy: autopsyArb,
});

describe('schemas', () => {
  it('parses every generated valid RunLog', () => {
    fc.assert(fc.property(runLogArb, (log) => runLogSchema.safeParse(log).success));
  });

  it('rejects a RunLog with a wrong schema version', () => {
    fc.assert(
      fc.property(runLogArb, fc.integer().filter((n) => n !== 1), (log, v) => !runLogSchema.safeParse({ ...log, schema: v }).success),
    );
  });

  it('rejects certificates whose verdict is not equivalent', () => {
    const side = { version: '1.0.0', vitals: 50, cves: [], build: 'passing', outdatedDeps: 0 };
    const base = {
      pkg: 'x', issuedAt: 't', runId: 'r', before: side, after: side, cvesClosed: [], depsUpdated: [], approved: false,
    };
    const eq = { seed: 1, totalRuns: 1, functionsTested: 1, functionsSkipped: 0 };
    expect(certificateSchema.safeParse({ ...base, equivalence: { ...eq, verdict: 'equivalent' } }).success).toBe(true);
    expect(certificateSchema.safeParse({ ...base, equivalence: { ...eq, verdict: 'diverged' } }).success).toBe(false);
  });
});
