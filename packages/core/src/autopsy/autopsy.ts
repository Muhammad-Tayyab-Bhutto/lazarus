import { LazarusError } from '../errors';
import type { AutopsyReport, Field } from '../schemas';
import {
  fetchDependencies, fetchGhCi, fetchGhLastCommit, fetchGhPackageName, fetchGhRepo,
  fetchNpm, fetchOsv, fetchWeeklyDownloads, type GhRepo, type NpmSummary,
} from './clients';
import { parseInput } from './parseInput';
import { computeVitals } from './vitals';

/** Fault injection for demos and e2e tests: LAZARUS_DISABLE_SOURCES=osv,downloads,github */
const disabled = (src: 'osv' | 'downloads' | 'github') =>
  (process.env.LAZARUS_DISABLE_SOURCES ?? '').split(',').map((x) => x.trim()).includes(src);
const off = (src: string): Promise<never> => Promise.reject(new LazarusError('UPSTREAM', `${src} disabled by LAZARUS_DISABLE_SOURCES`));

const reasonOf = (e: unknown) => (e instanceof Error ? e.message : 'Unknown error');
const unavailable = <T>(reason: string): Field<T> => ({ ok: false, reason });

async function settle<T, U>(p: Promise<T> | undefined, map: (v: T) => U | undefined, missing: string): Promise<Field<U>> {
  if (!p) return unavailable(missing);
  try {
    const v = map(await p);
    return v === undefined ? unavailable(missing) : { ok: true, value: v };
  } catch (e) {
    return unavailable(reasonOf(e));
  }
}

/**
 * Runs the Coroner. Throws LazarusError only when the target itself cannot be found/read
 * (BAD_INPUT, NOT_FOUND, PRIVATE, RATE_LIMITED, UPSTREAM). Every other failure degrades a single Field.
 */
export async function autopsy(query: string, opts: { now?: Date } = {}): Promise<AutopsyReport> {
  const now = opts.now ?? new Date();
  const parsed = parseInput(query);
  if (!parsed.ok) throw new LazarusError('BAD_INPUT', parsed.reason);
  const input = parsed.value;

  let npmP: Promise<NpmSummary> | undefined;
  let repoRef: { owner: string; name: string } | undefined;
  let ghRepoP: Promise<GhRepo> | undefined;
  let pkg: string;
  let npmName: string | undefined;

  if (input.kind === 'npm') {
    npmName = input.npmName;
    pkg = input.npmName;
    npmP = fetchNpm(npmName);
    npmP.catch(() => undefined);
    repoRef = (await npmP).repository; // NOT_FOUND / UPSTREAM are fatal for npm targets
    if (repoRef) { ghRepoP = disabled('github') ? off('GitHub') : fetchGhRepo(repoRef.owner, repoRef.name); ghRepoP.catch(() => undefined); }
  } else {
    repoRef = { owner: input.owner, name: input.repo };
    pkg = `${input.owner}/${input.repo}`;
    ghRepoP = fetchGhRepo(input.owner, input.repo);
    ghRepoP.catch(() => undefined);
    const gh = await ghRepoP; // NOT_FOUND / PRIVATE / RATE_LIMITED are fatal for repo targets
    const named = await fetchGhPackageName(input.owner, input.repo, gh.defaultBranch).catch(() => ({ name: undefined }));
    if (named.name) {
      npmName = named.name;
      pkg = named.name;
      npmP = fetchNpm(named.name);
      npmP.catch(() => undefined);
    }
  }

  const npmSettled = npmP ? await npmP.then((v) => ({ v }), (e: unknown) => ({ e })) : undefined;
  const npm = npmSettled && 'v' in npmSettled ? npmSettled.v : undefined;
  const npmReason = npmSettled && 'e' in npmSettled ? reasonOf(npmSettled.e) : npmName ? 'npm registry unavailable' : 'No npm package found for this repository';
  const gh = ghRepoP ? await ghRepoP.then((v) => v, () => undefined) : undefined;

  const downloadsP = npmName ? (disabled('downloads') ? off('npm downloads') : fetchWeeklyDownloads(npmName)) : undefined;
  const osvP = npmName && npm ? (disabled('osv') ? off('osv.dev') : fetchOsv(npmName, npm.latestVersion)) : undefined;
  const depsP = npm ? fetchDependencies(npm.dependencies) : undefined;
  const commitP = repoRef ? (disabled('github') ? off('GitHub') : fetchGhLastCommit(repoRef.owner, repoRef.name)) : undefined;
  const ciP = repoRef && gh ? (disabled('github') ? off('GitHub') : fetchGhCi(repoRef.owner, repoRef.name, gh.defaultBranch)) : undefined;
  for (const p of [downloadsP, osvP, depsP, commitP, ciP]) p?.catch(() => undefined);

  const noRepo = 'No GitHub repository linked';
  const [weeklyDownloads, cves, dependencies, lastCommit, ciStatus] = await Promise.all([
    settle(downloadsP, (d) => d.downloads, npmReason),
    settle(osvP, (c) => c, npmReason),
    settle(depsP, (d) => (Object.keys(npm?.dependencies ?? {}).length > 0 && d.length === 0 ? undefined : d), 'Could not resolve dependency versions'),
    settle(commitP, (c) => c.date, noRepo),
    settle(ciP, (c) => c.status, ghRepoP ? 'Repository metadata unavailable' : noRepo),
  ]);

  const lastPublish: Field<string> = npm?.lastPublish ? { ok: true, value: npm.lastPublish } : unavailable(npm ? 'No publish date in registry' : npmReason);
  const latestVersion: Field<string> = npm?.latestVersion ? { ok: true, value: npm.latestVersion } : unavailable(npmReason);
  const deprecated: Field<boolean> = npm ? { ok: true, value: npm.deprecated } : unavailable(npmReason);
  const archived: Field<boolean> = gh ? { ok: true, value: gh.archived } : unavailable(ghRepoP ? 'GitHub repository unavailable' : noRepo);

  const parts = { lastCommit, lastPublish, deprecated, archived, ciStatus, dependencies, cves };
  const { vitals, causeOfDeath, evidence } = computeVitals(parts, now);
  if (npm?.deprecatedMessage) evidence.unshift(`npm deprecation notice: ${npm.deprecatedMessage.slice(0, 160)}`);

  return {
    pkg,
    ...(repoRef ? { repo: repoRef } : {}),
    generatedAt: now.toISOString(),
    ...parts,
    latestVersion,
    weeklyDownloads,
    vitals,
    causeOfDeath,
    evidence,
  };
}
