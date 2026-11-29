import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { autopsyReportSchema } from '../schemas';
import { clearMemoryCache, configureCache, setFetch } from '../http';
import { autopsy } from './autopsy';

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
const NPM_DOC = {
  name: 'left-pad',
  'dist-tags': { latest: '1.3.0' },
  time: { '1.3.0': '2018-04-09T01:10:45.796Z' },
  repository: { url: 'git+https://github.com/stevemao/left-pad.git' },
  versions: { '1.3.0': { deprecated: 'use padStart', dependencies: { dep: '^1.0.0' } } },
};

function router(overrides: Record<string, () => Response> = {}) {
  const routes: [RegExp, () => Response][] = [
    [/registry\.npmjs\.org\/dep\/latest/, () => json({ version: '3.0.0' })],
    [/registry\.npmjs\.org\/left-pad$/, () => json(NPM_DOC)],
    [/api\.npmjs\.org\/downloads/, () => json({ downloads: 1000 })],
    [/api\.osv\.dev/, () => json({ vulns: [{ id: 'GHSA-x', database_specific: { severity: 'HIGH' } }] })],
    [/check-runs/, () => json({ check_runs: [] })],
    [/commits\?per_page=1/, () => json([{ commit: { committer: { date: '2019-03-14T00:00:00Z' } } }])],
    [/api\.github\.com\/repos\/stevemao\/left-pad$/, () => json({ archived: true, default_branch: 'master', pushed_at: '2019-04-19T00:00:00Z' })],
    [/raw\.githubusercontent\.com/, () => json({ name: 'left-pad' })],
  ];
  return async (url: string) => {
    for (const [re, fn] of [...Object.entries(overrides).map(([k, v]) => [new RegExp(k), v] as [RegExp, () => Response]), ...routes])
      if (re.test(url)) return fn();
    return new Response('', { status: 404 });
  };
}

beforeEach(() => { clearMemoryCache(); configureCache({ disk: false }); });
afterEach(() => setFetch(undefined));

describe('autopsy', () => {
  it('returns a full, schema-valid report', async () => {
    setFetch(router());
    const r = await autopsy('left-pad', { now: new Date('2026-11-29') });
    expect(autopsyReportSchema.safeParse(r).success).toBe(true);
    expect(r.vitals.score).toBeLessThan(30);
    expect(r.causeOfDeath).toBe('abandoned');
    expect(r.cves).toEqual({ ok: true, value: [{ id: 'GHSA-x', severity: 'HIGH', summary: '' }] });
    expect(r.dependencies).toMatchObject({ ok: true, value: [{ name: 'dep', majorsBehind: 2 }] });
    expect(r.repo).toEqual({ owner: 'stevemao', name: 'left-pad' });
  });

  it('degrades to a partial report when one source fails', async () => {
    setFetch(router({ 'api\\.osv\\.dev': () => new Response('', { status: 500 }), 'api\\.npmjs\\.org/downloads': () => new Response('', { status: 429 }) }));
    const r = await autopsy('left-pad');
    expect(r.cves.ok).toBe(false);
    expect(r.weeklyDownloads.ok).toBe(false);
    expect(r.lastPublish.ok).toBe(true);
    expect(autopsyReportSchema.safeParse(r).success).toBe(true);
  });

  it('degrades GitHub fields on rate limit for npm targets', async () => {
    setFetch(router({
      'api\\.github\\.com': () => new Response('', { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1800000000' } }),
    }));
    const r = await autopsy('left-pad');
    expect(r.archived).toMatchObject({ ok: false });
    expect(r.lastCommit).toMatchObject({ ok: false });
    expect(r.lastPublish.ok).toBe(true);
  });

  it('accepts a GitHub URL and resolves the npm name', async () => {
    setFetch(router());
    const r = await autopsy('https://github.com/stevemao/left-pad');
    expect(r.pkg).toBe('left-pad');
    expect(r.latestVersion).toEqual({ ok: true, value: '1.3.0' });
  });

  it('throws BAD_INPUT, NOT_FOUND, PRIVATE', async () => {
    setFetch(router());
    await expect(autopsy('not a name')).rejects.toMatchObject({ code: 'BAD_INPUT' });
    await expect(autopsy('does-not-exist')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    setFetch(router({ 'api\\.github\\.com/repos/o/secret': () => new Response('', { status: 403 }) }));
    await expect(autopsy('github.com/o/secret')).rejects.toMatchObject({ code: 'PRIVATE' });
  });

  it('is identical for identical inputs within TTL', async () => {
    setFetch(router());
    const now = new Date('2026-11-29');
    expect(await autopsy('left-pad', { now })).toEqual(await autopsy('left-pad', { now }));
  });
});

describe('LAZARUS_DISABLE_SOURCES', () => {
  it('forces a single source to fail while the rest still resolve', async () => {
    process.env.LAZARUS_DISABLE_SOURCES = 'osv';
    try {
      setFetch(router());
      const r = await autopsy('left-pad');
      expect(r.cves).toEqual({ ok: false, reason: 'osv.dev disabled by LAZARUS_DISABLE_SOURCES' });
      expect(r.weeklyDownloads.ok).toBe(true);
      expect(r.archived.ok).toBe(true);
    } finally { delete process.env.LAZARUS_DISABLE_SOURCES; }
  });
});
