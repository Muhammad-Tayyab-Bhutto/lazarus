import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LazarusError } from './errors';

export interface HttpOptions {
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: unknown;
  timeoutMs?: number;
  retries?: number;
  ttlMs?: number;
  /** Reduce the parsed response before it is cached and returned (keeps big payloads out of the cache). */
  transform?: (json: any) => unknown;
  /** Treat 403 (non rate-limit) as a private resource. */
  github?: boolean;
}

export const DEFAULT_TTL_MS = 60 * 60 * 1000;
export const DEFAULT_TIMEOUT_MS = 8000;

type FetchLike = (url: string, init?: any) => Promise<Response>;
let fetchImpl: FetchLike = (url, init) => fetch(url, init);
export const setFetch = (f: FetchLike | undefined) => {
  fetchImpl = f ?? ((url, init) => fetch(url, init));
};

interface Entry { ts: number; data: unknown }
const memory = new Map<string, Entry>();
let cacheDir: string | null | undefined;
let diskEnabled = true;
export const configureCache = (opts: { dir?: string; disk?: boolean }) => {
  if (opts.dir !== undefined) cacheDir = opts.dir;
  if (opts.disk !== undefined) diskEnabled = opts.disk;
};
export const clearMemoryCache = () => memory.clear();
const dir = () => cacheDir ?? process.env.LAZARUS_CACHE_DIR ?? join(tmpdir(), 'lazarus-cache');

const keyOf = (url: string, o: HttpOptions) =>
  createHash('sha256').update(`${o.method ?? 'GET'} ${url} ${JSON.stringify(o.body ?? null)}`).digest('hex');

async function readCache(key: string): Promise<Entry | undefined> {
  const m = memory.get(key);
  if (m) return m;
  if (!diskEnabled) return undefined;
  try {
    const e = JSON.parse(await readFile(join(dir(), `${key}.json`), 'utf8')) as Entry;
    memory.set(key, e);
    return e;
  } catch {
    return undefined;
  }
}

async function writeCache(key: string, entry: Entry) {
  memory.set(key, entry);
  if (!diskEnabled) return;
  try {
    await mkdir(dir(), { recursive: true });
    await writeFile(join(dir(), `${key}.json`), JSON.stringify(entry));
  } catch {
    /* disk cache is best-effort (read-only filesystems on serverless) */
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function classify(res: Response, url: string, github?: boolean): LazarusError {
  const reset = res.headers.get('x-ratelimit-reset');
  const remaining = res.headers.get('x-ratelimit-remaining');
  const resetAt = reset ? new Date(Number(reset) * 1000).toISOString() : undefined;
  const base = { status: res.status, resetAt };
  if (res.status === 429 || (res.status === 403 && remaining === '0'))
    return new LazarusError('RATE_LIMITED', `Rate limited by ${new URL(url).host}${resetAt ? ` until ${resetAt}` : ''}`, base);
  if (res.status === 404) return new LazarusError('NOT_FOUND', `Not found: ${new URL(url).pathname}`, base);
  if (res.status === 403 || res.status === 401)
    return new LazarusError(github ? 'PRIVATE' : 'UPSTREAM', `Access denied by ${new URL(url).host}`, base);
  return new LazarusError('UPSTREAM', `${new URL(url).host} responded ${res.status}`, base);
}

/** Fetch JSON with timeout, one retry on 5xx/network errors, typed errors and a 1h cache. */
export async function fetchJson<T = unknown>(url: string, o: HttpOptions = {}): Promise<T> {
  const key = keyOf(url, o);
  const ttl = o.ttlMs ?? DEFAULT_TTL_MS;
  const cached = await readCache(key);
  if (cached && Date.now() - cached.ts < ttl) return cached.data as T;

  const retries = o.retries ?? 1;
  let lastErr: LazarusError | undefined;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), o.timeoutMs ?? DEFAULT_TIMEOUT_MS);
      let res: Response;
      try {
        res = await fetchImpl(url, {
          method: o.method ?? 'GET',
          headers: { accept: 'application/json', 'user-agent': 'lazarus-coroner', ...o.headers, ...(o.body ? { 'content-type': 'application/json' } : {}) },
          body: o.body ? JSON.stringify(o.body) : undefined,
          signal: ctrl.signal,
        });
      } finally {
        clearTimeout(timer);
      }
      if (res.ok) {
        const json = await res.json();
        const data = o.transform ? o.transform(json) : json;
        await writeCache(key, { ts: Date.now(), data });
        return data as T;
      }
      lastErr = classify(res, url, o.github);
      if (res.status < 500) break; // 4xx: do not retry
    } catch (e) {
      if (e instanceof LazarusError) throw e;
      const aborted = e instanceof Error && e.name === 'AbortError';
      lastErr = new LazarusError('UPSTREAM', aborted ? `Timed out after ${o.timeoutMs ?? DEFAULT_TIMEOUT_MS}ms: ${new URL(url).host}` : `Network error: ${new URL(url).host}`);
    }
    if (attempt < retries) await sleep(250 * (attempt + 1));
  }
  // Serve stale data when upstream is limited or down.
  if (cached && (lastErr!.code === 'RATE_LIMITED' || lastErr!.code === 'UPSTREAM')) return cached.data as T;
  throw lastErr!;
}
