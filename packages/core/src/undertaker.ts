import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { LazarusError } from './errors';
import type { ResurrectionCertificate, RunLog } from './schemas';

const run = promisify(execFile);

/** Same gate as the PreToolUse hook, enforced in code for commands that call `gh` on the Undertaker's behalf. */
export function requireApproval(log: RunLog): void {
  if (log.exorcism?.verdict !== 'equivalent' || log.exorcism.counts.undeclaredDivergences !== 0)
    throw new LazarusError('BAD_INPUT', 'Refusing: the run is not proven equivalent with zero undeclared divergences');
  if (!log.approval?.by || log.approval.confirmedPkg !== log.pkg)
    throw new LazarusError('BAD_INPUT', `Refusing: no human approval recorded. Run: pnpm lazarus approve --run <log> --by <name> --confirm ${log.pkg}`);
}

const REPO = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/;
const BRANCH = /^[A-Za-z0-9._\/-]{1,100}$/;
export const assertRepo = (r: string) => { if (!REPO.test(r)) throw new LazarusError('BAD_INPUT', `Invalid repo "${r}"`); return r; };
export const assertBranch = (b: string) => { if (!BRANCH.test(b) || b.includes('..')) throw new LazarusError('BAD_INPUT', `Invalid branch "${b}"`); return b; };

type Conclusion = NonNullable<ResurrectionCertificate['ci']>['conclusion'];
export const toConclusion = (c: string | null | undefined): Conclusion =>
  c === 'success' || c === 'failure' || c === 'cancelled' || c === 'timed_out' ? c : 'other';

/** Only a successful run counts as "passing"; anything else is "failing". Never "unknown" once CI has run. */
export const buildFromConclusion = (c: Conclusion): 'passing' | 'failing' => (c === 'success' ? 'passing' : 'failing');

export interface GhRun { databaseId: number; status: string; conclusion: string | null; url: string; headSha: string }

/** Newest completed run for exactly this commit; runs for other commits never count. */
export function pickRunForSha(runs: GhRun[], sha: string): GhRun | undefined {
  return runs.filter((r) => r.headSha === sha && r.status === 'completed').sort((a, b) => b.databaseId - a.databaseId)[0];
}

async function gh(args: string[]): Promise<string> {
  try { return (await run('gh', args, { timeout: 60_000, maxBuffer: 10 * 1024 * 1024 })).stdout; }
  catch (e) { throw new LazarusError('UPSTREAM', `gh ${args.slice(0, 3).join(' ')} failed: ${String((e as { stderr?: string }).stderr ?? e).slice(0, 300)}`); }
}

/** Forks start with Actions workflows disabled. Enables Actions and the CI workflow on the fork. */
export async function enableForkActions(repo: string, workflow = 'ci.yml') {
  assertRepo(repo);
  await gh(['api', '-X', 'PUT', `repos/${repo}/actions/permissions`, '-F', 'enabled=true']);
  await gh(['workflow', 'enable', workflow, '--repo', repo]).catch(() => undefined); // already enabled is fine
}

export async function dispatchCi(repo: string, branch: string, workflow = 'ci.yml') {
  await gh(['workflow', 'run', workflow, '--repo', assertRepo(repo), '--ref', assertBranch(branch)]);
}

export async function waitForCi(repo: string, branch: string, sha: string, opts: { timeoutMs?: number; pollMs?: number; workflow?: string } = {}) {
  assertRepo(repo); assertBranch(branch);
  const deadline = Date.now() + (opts.timeoutMs ?? 20 * 60_000);
  while (Date.now() < deadline) {
    const out = await gh(['run', 'list', '--repo', repo, '--branch', branch, '--workflow', opts.workflow ?? 'ci.yml', '--json', 'databaseId,status,conclusion,url,headSha', '--limit', '10']);
    const hit = pickRunForSha(JSON.parse(out) as GhRun[], sha);
    if (hit) {
      const view = JSON.parse(await gh(['run', 'view', String(hit.databaseId), '--repo', repo, '--json', 'jobs'])) as { jobs: { name: string; conclusion: string | null }[] };
      return { conclusion: toConclusion(hit.conclusion), url: hit.url, sha: hit.headSha, jobs: view.jobs.map((j) => ({ name: j.name, conclusion: j.conclusion ?? 'unknown' })) };
    }
    await new Promise((r) => setTimeout(r, opts.pollMs ?? 15_000));
  }
  throw new LazarusError('UPSTREAM', 'Timed out waiting for CI to finish');
}
