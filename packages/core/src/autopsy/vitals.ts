import type { AutopsyReport, CauseOfDeath, Field, Severity } from '../schemas';

export type VitalsInput = Pick<
  AutopsyReport,
  'lastCommit' | 'lastPublish' | 'deprecated' | 'archived' | 'ciStatus' | 'dependencies' | 'cves'
>;

export const CAPS = { publish: 35, commit: 15, deprecated: 20, archived: 10, cves: 25, deps: 10, ci: 5 } as const;
export const CVE_WEIGHT: Record<Severity, number> = { LOW: 2, MODERATE: 5, HIGH: 10, CRITICAL: 15, UNKNOWN: 5 };
const MONTH_MS = 30.44 * 24 * 3600 * 1000;

const monthsSince = (iso: string, now: Date): number | undefined => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? undefined : Math.max(0, (now.getTime() - t) / MONTH_MS);
};
const val = <T>(f: Field<T>): T | undefined => (f.ok ? f.value : undefined);

/** Pure and deterministic: 100 minus capped penalties. Unavailable fields cost nothing and are listed as unknown. */
export function computeVitals(
  input: VitalsInput,
  now: Date,
): { vitals: AutopsyReport['vitals']; causeOfDeath: CauseOfDeath; evidence: string[] } {
  const evidence: string[] = [];
  const b: Record<string, number> = {};

  const pub = val(input.lastPublish);
  const pm = pub ? monthsSince(pub, now) : undefined;
  b.publish = pm === undefined ? 0 : Math.min(CAPS.publish, pm);
  if (pm === undefined) evidence.push('Last publish date unknown');
  else if (pm >= 12) evidence.push(`Last published ${Math.floor(pm)} months ago`);

  const com = val(input.lastCommit);
  const cm = com ? monthsSince(com, now) : undefined;
  b.commit = cm === undefined ? 0 : Math.min(CAPS.commit, cm * 0.5);
  if (cm === undefined) evidence.push('Last commit date unknown');
  else if (cm >= 12) evidence.push(`Last commit ${Math.floor(cm)} months ago`);

  const dep = val(input.deprecated);
  b.deprecated = dep ? CAPS.deprecated : 0;
  if (dep) evidence.push('Marked deprecated on npm');
  if (dep === undefined) evidence.push('Deprecation status unknown');

  const arch = val(input.archived);
  b.archived = arch ? CAPS.archived : 0;
  if (arch) evidence.push('GitHub repository is archived');
  if (arch === undefined) evidence.push('Archive status unknown');

  const cves = val(input.cves);
  b.cves = cves ? Math.min(CAPS.cves, cves.reduce((s, c) => s + CVE_WEIGHT[c.severity], 0)) : 0;
  if (cves?.length) evidence.push(`${cves.length} known vulnerabilit${cves.length === 1 ? 'y' : 'ies'}`);
  if (!cves) evidence.push('Vulnerability data unknown');

  const deps = val(input.dependencies);
  const behind = deps ? deps.reduce((s, d) => s + d.majorsBehind, 0) : 0;
  b.deps = Math.min(CAPS.deps, behind * 2);
  if (behind > 0) evidence.push(`Dependencies are ${behind} major version${behind === 1 ? '' : 's'} behind`);
  if (!deps) evidence.push('Dependency data unknown');

  const ci = val(input.ciStatus);
  b.ci = ci === 'failing' ? CAPS.ci : 0;
  if (ci === 'failing') evidence.push('CI is failing on the default branch');
  if (ci === undefined) evidence.push('CI status unknown');

  const total = Object.values(b).reduce((s, n) => s + n, 0);
  const score = Math.max(0, Math.min(100, Math.round(100 - total)));
  const breakdown = Object.fromEntries(Object.entries(b).map(([k, v]) => [k, Math.round(v * 10) / 10]));

  const groups: [CauseOfDeath, number][] = [
    ['abandoned', b.publish! + b.commit! + b.archived!],
    ['vulnerable', b.cves!],
    ['deprecated', b.deprecated!],
    ['build-broken', b.ci!],
    ['stale-deps', b.deps!],
  ];
  let causeOfDeath: CauseOfDeath = 'alive';
  // An unpatched HIGH/CRITICAL advisory means the package is not alive, whatever the score says.
  if (hasUnpatchedSevereCve(cves)) causeOfDeath = 'vulnerable';
  if (score < 70) {
    let best = 0;
    for (const [c, w] of groups) if (w > best) { best = w; causeOfDeath = c; }
  }
  return { vitals: { score, breakdown }, causeOfDeath, evidence };
}

/**
 * osv.dev is queried for the latest published version, so every advisory it returns still affects that version:
 * it is unpatched by definition. Unknown CVE data (source unavailable) does not trigger the rule.
 */
export function hasUnpatchedSevereCve(cves: { severity: string }[] | undefined): boolean {
  return !!cves?.some((c) => c.severity === 'HIGH' || c.severity === 'CRITICAL');
}

export const PULSE_MIN_SCORE = 50;

/** The heartbeat state for the slab: a pulse needs a score of 50+ AND no unpatched HIGH/CRITICAL CVE. */
export function pulseFor(report: { vitals: { score: number }; cves: Field<{ severity: string }[]> }): 'pulse' | 'flatline' {
  const cves = report.cves.ok ? report.cves.value : undefined;
  return report.vitals.score >= PULSE_MIN_SCORE && !hasUnpatchedSevereCve(cves) ? 'pulse' : 'flatline';
}
