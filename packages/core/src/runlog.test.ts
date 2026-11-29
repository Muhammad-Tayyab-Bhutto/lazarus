import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fc from 'fast-check';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appendEvent, createRunLog, newRunId, parseRunLog, pkgSlug, readRunLog, recordApproval, runLogPath, setExorcism } from './runlog';
import type { AutopsyReport, ExorcismResult, RunEvent } from './schemas';

const f = <T>(value: T) => ({ ok: true as const, value });
const autopsy: AutopsyReport = {
  pkg: 'x', generatedAt: '2026-01-01T00:00:00.000Z', lastCommit: f('2020-01-01'), lastPublish: f('2020-01-01'), latestVersion: f('1.0.0'),
  deprecated: f(false), archived: f(false), ciStatus: f('none'), weeklyDownloads: f(10), dependencies: f([]), cves: f([]),
  vitals: { score: 40, breakdown: {} }, causeOfDeath: 'abandoned', evidence: [],
};
const equivalent: ExorcismResult = { seed: 1, verdict: 'equivalent', totalRuns: 2, counts: { equivalentInputs: 2, declaredDivergences: 0, undeclaredDivergences: 0 }, functions: [] };
const eventArb: fc.Arbitrary<Omit<RunEvent, 'ts'>> = fc.record({
  bot: fc.constantFrom('coroner', 'medium', 'surgeon', 'exorcist', 'undertaker') as fc.Arbitrary<'coroner'>,
  action: fc.string({ minLength: 1 }), status: fc.constantFrom('started', 'ok', 'failed', 'skipped', 'awaiting-approval') as fc.Arbitrary<'ok'>,
  summary: fc.string(),
});

let dir: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'lz-runlog-')); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

describe('run log', () => {
  it('append never changes or reorders earlier events, and the file always validates', async () => {
    await fc.assert(fc.asyncProperty(fc.array(eventArb, { minLength: 1, maxLength: 8 }), async (events) => {
      const p = join(dir, `${Math.random()}.json`);
      await createRunLog(p, { id: 'r', pkg: 'x', originalVersion: '1', revivedVersion: '2', autopsy });
      const seen: RunEvent[] = [];
      for (const e of events) {
        const log = await appendEvent(p, e);
        seen.push(log.events.at(-1)!);
        expect(log.events.slice(0, seen.length)).toEqual(seen);
      }
      const disk = await readRunLog(p);
      return disk.events.length === events.length && disk.events.every((e, i) => e.action === events[i]!.action);
    }), { numRuns: 25 });
  });

  it('rejects invalid logs with INVALID_RUNLOG and names the field', async () => {
    const p = join(dir, 'bad.json');
    await writeFile(p, JSON.stringify({ schema: 1, id: 'r' }));
    await expect(readRunLog(p)).rejects.toMatchObject({ code: 'INVALID_RUNLOG' });
    await writeFile(p, 'not json');
    await expect(readRunLog(p)).rejects.toMatchObject({ code: 'INVALID_RUNLOG' });
    expect(() => parseRunLog({})).toThrow(/Invalid run log at/);
    await expect(readRunLog(join(dir, 'missing.json'))).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('approval requires an equivalent verdict and the exact package name', async () => {
    const p = join(dir, 'a.json');
    await createRunLog(p, { id: 'r', pkg: 'x', originalVersion: '1', revivedVersion: '2', autopsy });
    await expect(recordApproval(p, { by: 'me', confirmedPkg: 'x' })).rejects.toMatchObject({ code: 'BAD_INPUT' }); // no exorcism yet
    await setExorcism(p, equivalent);
    await expect(recordApproval(p, { by: 'me', confirmedPkg: 'y' })).rejects.toMatchObject({ code: 'BAD_INPUT' });
    const log = await recordApproval(p, { by: 'me', confirmedPkg: 'x' });
    expect(log.approval?.by).toBe('me');
    await setExorcism(p, { ...equivalent, verdict: 'diverged', counts: { ...equivalent.counts, undeclaredDivergences: 1, equivalentInputs: 1 } });
    await expect(recordApproval(p, { by: 'me', confirmedPkg: 'x' })).rejects.toMatchObject({ code: 'BAD_INPUT' });
  });

  it('paths: scoped packages map to one directory and run ids are filesystem safe', () => {
    expect(pkgSlug('@a/b')).toBe('@a__b');
    expect(runLogPath('/r', '@a/b', 'id')).toBe('/r/runs/@a__b/id.json');
    fc.assert(fc.property(fc.date({ noInvalidDate: true, min: new Date('2000-01-01'), max: new Date('2100-01-01') }), (d) => /^[0-9TZ-]+$/.test(newRunId(d))));
  });
});
