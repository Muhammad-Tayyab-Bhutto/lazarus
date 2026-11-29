// Live e2e: hits the real npm/GitHub APIs through a running production build with osv.dev forced to fail.
// Run: pnpm --filter @lazarus/web build && pnpm --filter @lazarus/web test:e2e
import { spawn, type ChildProcess } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const PORT = 3120;
const BASE = `http://localhost:${PORT}`;
let server: ChildProcess;

async function waitReady() {
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(BASE)).ok) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('next start did not become ready');
}

beforeAll(async () => {
  server = spawn('pnpm', ['exec', 'next', 'start', '-p', String(PORT)], {
    cwd: new URL('..', import.meta.url).pathname,
    env: { ...process.env, LAZARUS_DISABLE_SOURCES: 'osv', LAZARUS_CACHE_DIR: '/tmp/lazarus-e2e-cache' },
    stdio: 'ignore',
  });
  await waitReady();
}, 60_000);

afterAll(() => { server?.kill(); });

describe('partial autopsy with osv.dev disabled', () => {
  it('API returns 200 with cves unavailable and everything else intact', async () => {
    const res = await fetch(`${BASE}/api/autopsy?q=left-pad`);
    expect(res.status).toBe(200);
    const r = await res.json();
    expect(r.cves.ok).toBe(false);
    expect(r.cves.reason).toMatch(/osv\.dev/);
    expect(r.lastPublish.ok).toBe(true);
    expect(r.weeklyDownloads.ok).toBe(true);
    expect(r.vitals.score).toBeGreaterThanOrEqual(0);
  }, 120_000);

  it('slab page renders the partial report without crashing', async () => {
    const res = await fetch(`${BASE}/slab/left-pad`);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('left-pad');
    expect(html).toContain('Vulnerability data unknown');
    expect(html).toMatch(/unknown/);
    expect(html).not.toContain('The autopsy failed');
  }, 120_000);
});
