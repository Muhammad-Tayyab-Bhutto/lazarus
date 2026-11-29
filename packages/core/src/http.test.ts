import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { fetchJson, setFetch, clearMemoryCache, configureCache } from './http';

const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' }, ...init });

beforeEach(() => { clearMemoryCache(); configureCache({ disk: false }); });
afterEach(() => setFetch(undefined));

describe('fetchJson', () => {
  it('returns data and caches it', async () => {
    let calls = 0;
    setFetch(async () => { calls++; return json({ a: 1 }); });
    expect(await fetchJson('https://x.test/a')).toEqual({ a: 1 });
    expect(await fetchJson('https://x.test/a')).toEqual({ a: 1 });
    expect(calls).toBe(1);
  });

  it('retries once on 5xx', async () => {
    let calls = 0;
    setFetch(async () => (++calls === 1 ? new Response('', { status: 503 }) : json({ ok: true })));
    expect(await fetchJson('https://x.test/b')).toEqual({ ok: true });
    expect(calls).toBe(2);
  });

  it('does not retry 4xx and maps 404 to NOT_FOUND', async () => {
    let calls = 0;
    setFetch(async () => { calls++; return new Response('', { status: 404 }); });
    await expect(fetchJson('https://x.test/c')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(calls).toBe(1);
  });

  it('maps GitHub rate limit to RATE_LIMITED with reset time', async () => {
    setFetch(async () => new Response('', { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1800000000' } }));
    await expect(fetchJson('https://api.github.com/x', { github: true })).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      details: { resetAt: new Date(1800000000 * 1000).toISOString() },
    });
  });

  it('maps GitHub 403 without rate-limit headers to PRIVATE', async () => {
    setFetch(async () => new Response('', { status: 403 }));
    await expect(fetchJson('https://api.github.com/y', { github: true })).rejects.toMatchObject({ code: 'PRIVATE' });
  });

  it('times out as UPSTREAM', async () => {
    setFetch((_u, init) => new Promise((_r, rej) => init.signal.addEventListener('abort', () => rej(Object.assign(new Error('abort'), { name: 'AbortError' })))));
    await expect(fetchJson('https://x.test/slow', { timeoutMs: 20, retries: 0 })).rejects.toMatchObject({ code: 'UPSTREAM' });
  });

  it('serves stale cache when upstream is rate limited', async () => {
    setFetch(async () => json({ v: 1 }));
    await fetchJson('https://x.test/d', { ttlMs: 0 });
    setFetch(async () => new Response('', { status: 429 }));
    expect(await fetchJson('https://x.test/d', { ttlMs: 0 })).toEqual({ v: 1 });
  });
});
