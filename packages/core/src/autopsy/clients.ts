import { fetchJson } from '../http';
import type { Cve, Dependency, Severity } from '../schemas';

const REGISTRY = 'https://registry.npmjs.org';
const encodeName = (name: string) => name.replace('/', '%2F');

// ---------- npm registry ----------
export interface NpmSummary {
  name: string;
  latestVersion: string;
  lastPublish?: string;
  deprecated: boolean;
  deprecatedMessage?: string;
  dependencies: Record<string, string>;
  repository?: { owner: string; name: string };
}

export function repoFromUrl(raw: unknown): { owner: string; name: string } | undefined {
  const url = typeof raw === 'string' ? raw : (raw as { url?: string } | undefined)?.url;
  if (!url) return undefined;
  const m = /github(?:\.com)?[:/]([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?(?:[/#?].*)?$/i.exec(url);
  return m ? { owner: m[1]!, name: m[2]! } : undefined;
}

export function summarizeNpm(json: any): NpmSummary {
  const latest: string = json?.['dist-tags']?.latest ?? Object.keys(json?.versions ?? {}).at(-1) ?? '';
  const v = json?.versions?.[latest] ?? {};
  const dep = typeof v.deprecated === 'string' ? v.deprecated : undefined;
  return {
    name: json?.name,
    latestVersion: latest,
    lastPublish: json?.time?.[latest] ?? json?.time?.modified,
    deprecated: dep !== undefined,
    deprecatedMessage: dep,
    dependencies: v.dependencies ?? {},
    repository: repoFromUrl(v.repository ?? json?.repository),
  };
}

export const fetchNpm = (name: string) =>
  fetchJson<NpmSummary>(`${REGISTRY}/${encodeName(name)}`, { transform: summarizeNpm });

export const fetchLatestVersion = (name: string) =>
  fetchJson<{ version: string }>(`${REGISTRY}/${encodeName(name)}/latest`, {
    transform: (j) => ({ version: String(j?.version ?? '') }),
  });

export const fetchWeeklyDownloads = (name: string) =>
  fetchJson<{ downloads: number }>(`https://api.npmjs.org/downloads/point/last-week/${encodeName(name)}`, {
    transform: (j) => ({ downloads: Number(j?.downloads ?? 0) }),
  });

/** Major versions between the lowest major in a declared range and the latest. */
export function majorsBehind(declared: string, latest: string): number {
  const d = /(\d+)/.exec(declared);
  const l = /^(\d+)/.exec(latest);
  if (!d || !l) return 0;
  return Math.max(0, Number(l[1]) - Number(d[1]));
}

export async function fetchDependencies(deps: Record<string, string>, limit = 50): Promise<Dependency[]> {
  const entries = Object.entries(deps).slice(0, limit);
  const settled = await Promise.allSettled(entries.map(([n]) => fetchLatestVersion(n)));
  const out: Dependency[] = [];
  entries.forEach(([name, declared], i) => {
    const r = settled[i]!;
    if (r.status === 'fulfilled' && r.value.version)
      out.push({ name, declared, latest: r.value.version, majorsBehind: majorsBehind(declared, r.value.version) });
  });
  return out;
}

// ---------- GitHub ----------
const GH = 'https://api.github.com';
const ghHeaders = (): Record<string, string> => ({
  accept: 'application/vnd.github+json',
  'x-github-api-version': '2022-11-28',
  ...(process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
});

export interface GhRepo { archived: boolean; pushedAt?: string; defaultBranch: string; fullName: string }

export const fetchGhRepo = (owner: string, repo: string) =>
  fetchJson<GhRepo>(`${GH}/repos/${owner}/${repo}`, {
    headers: ghHeaders(),
    github: true,
    transform: (j) => ({
      archived: Boolean(j?.archived),
      pushedAt: j?.pushed_at,
      defaultBranch: j?.default_branch ?? 'main',
      fullName: j?.full_name ?? `${owner}/${repo}`,
    }),
  });

export const fetchGhLastCommit = (owner: string, repo: string) =>
  fetchJson<{ date?: string }>(`${GH}/repos/${owner}/${repo}/commits?per_page=1`, {
    headers: ghHeaders(),
    github: true,
    transform: (j) => ({ date: j?.[0]?.commit?.committer?.date ?? j?.[0]?.commit?.author?.date }),
  });

export function ciFromRuns(conclusions: (string | null)[]): 'passing' | 'failing' | 'none' {
  if (conclusions.length === 0) return 'none';
  if (conclusions.some((c) => c === 'failure' || c === 'timed_out' || c === 'cancelled' || c === 'action_required')) return 'failing';
  return 'passing';
}

export const fetchGhCi = (owner: string, repo: string, ref: string) =>
  fetchJson<{ status: 'passing' | 'failing' | 'none' }>(`${GH}/repos/${owner}/${repo}/commits/${encodeURIComponent(ref)}/check-runs?per_page=50`, {
    headers: ghHeaders(),
    github: true,
    transform: (j) => ({ status: ciFromRuns((j?.check_runs ?? []).map((r: any) => r.conclusion ?? null)) }),
  });

// ---------- osv.dev ----------
const SEVERITIES: Severity[] = ['LOW', 'MODERATE', 'HIGH', 'CRITICAL'];

export function parseOsv(json: any): Cve[] {
  return (json?.vulns ?? []).map((v: any): Cve => {
    const raw = String(v?.database_specific?.severity ?? '').toUpperCase();
    const severity = (SEVERITIES as string[]).includes(raw) ? (raw as Severity) : 'UNKNOWN';
    let fixedIn: string | undefined;
    for (const a of v?.affected ?? [])
      for (const r of a?.ranges ?? [])
        for (const e of r?.events ?? []) if (!fixedIn && e?.fixed) fixedIn = String(e.fixed);
    const cve = (v?.aliases ?? []).find((a: string) => a.startsWith('CVE-'));
    return { id: cve ?? String(v?.id), severity, summary: String(v?.summary ?? v?.details ?? '').slice(0, 300), ...(fixedIn ? { fixedIn } : {}) };
  });
}

export const fetchOsv = (name: string, version: string) =>
  fetchJson<Cve[]>('https://api.osv.dev/v1/query', {
    method: 'POST',
    body: { package: { name, ecosystem: 'npm' }, version },
    transform: parseOsv,
  });

// ---------- package name from a GitHub repo ----------
export const fetchGhPackageName = (owner: string, repo: string, branch: string) =>
  fetchJson<{ name?: string }>(`https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(branch)}/package.json`, {
    transform: (j) => ({ name: typeof j?.name === 'string' ? j.name : undefined }),
  });
