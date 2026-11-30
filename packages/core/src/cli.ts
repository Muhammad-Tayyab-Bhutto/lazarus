#!/usr/bin/env tsx
// LAZARUS command line: the glue the Kiro agents call (via shell) to read/write the run log.
//   lazarus autopsy <pkg|url> [--root DIR] [--run PATH]
//   lazarus event --run PATH --bot BOT --action A --status S --summary TEXT [--via kiro-agent|ide-chat|tool] [--artifact kind=path-or-url]...
//   lazarus set-version --run PATH --version V
//   lazarus exorcise --run PATH --config FILE [--runs N]
//   lazarus certify --run PATH --input FILE.json     (writes <run>.certificate.json; refuses unless equivalent)
//   lazarus link --run PATH [--fork URL] [--pr URL] [--pr-state draft|open]   (records fork/PR links for the certificate)
//   lazarus ci --run PATH --repo OWNER/NAME --branch B   (after approval: enable Actions on the fork, wait for CI, record the result)
//   lazarus collect-specs --run PATH --from DIR   (copies the Medium's .kiro/specs/<pkg> into runs/<pkg>/<id>/specs and logs them)
//   lazarus approve --run PATH --by NAME --confirm PKG     (human only; agents must not call this)
import { dirname, relative, resolve as resolvePath } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { readFile, writeFile } from 'node:fs/promises';
import { autopsy } from './autopsy/autopsy';
import { computeVitals } from './autopsy/vitals';
import { buildCertificate, type CertifyInput } from './certificate/certificate';
import { buildFromConclusion, dispatchCi, enableForkActions, requireApproval, waitForCi, assertBranch, assertRepo } from './undertaker';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync } from 'node:fs';
import { LazarusError } from './errors';
import { exorcise, type ExorciseOptions } from './exorcist';
import { appendEvent, createRunLog, newRunId, readRunLog, recordApproval, runLogPath, setExorcism, setRevivedVersion } from './runlog';
import { botSchema, type RunEvent } from './schemas';

// `pnpm exec` changes cwd to the package; INIT_CWD is where the user (or agent) actually ran the command.
const BASE = process.env.INIT_CWD ?? process.cwd();
const resolve = (p: string) => resolvePath(BASE, p);
function repoRoot(from: string): string {
  if (process.env.LAZARUS_ROOT) return resolvePath(process.env.LAZARUS_ROOT);
  for (let d = from; ; d = dirname(d)) { if (existsSync(resolvePath(d, 'pnpm-workspace.yaml')) || dirname(d) === d) return d; }
}

// Run logs are committed and published: store repo-relative paths, never absolute ones that contain a username.
const rel = (p: string) => relative(repoRoot(BASE), p) || p;

const [cmd, ...rest] = process.argv.slice(2);
const { values, positionals } = parseArgs({
  args: rest, allowPositionals: true,
  options: { root: { type: 'string' }, run: { type: 'string' }, bot: { type: 'string' }, action: { type: 'string' }, status: { type: 'string' }, summary: { type: 'string' },
    artifact: { type: 'string', multiple: true }, via: { type: 'string' }, version: { type: 'string' }, config: { type: 'string' }, input: { type: 'string' }, from: { type: 'string' }, repo: { type: 'string' }, branch: { type: 'string' }, fork: { type: 'string' }, pr: { type: 'string' }, 'pr-state': { type: 'string' }, runs: { type: 'string' }, by: { type: 'string' }, confirm: { type: 'string' } },
});
// Crew bots set LAZARUS_VIA=crew once in the gateway environment, so every event they cause is tagged without relying on the model remembering a flag.
const VIA_DEFAULT = (process.env.LAZARUS_VIA as RunEvent['via'] | undefined) ?? undefined;
const viaOf = (explicit?: string) => (explicit as RunEvent['via'] | undefined) ?? VIA_DEFAULT ?? 'tool';
const need = (k: keyof typeof values) => { const v = values[k]; if (!v || Array.isArray(v)) throw new LazarusError('BAD_INPUT', `Missing --${k}`); return v as string; };
const out_ = (o: unknown) => console.log(JSON.stringify(o, null, 2));
const out = out_;

async function main() {
  const root = values.root ? resolve(values.root) : repoRoot(BASE);
  switch (cmd) {
    case 'autopsy': {
      const q = positionals[0]; if (!q) throw new LazarusError('BAD_INPUT', 'Usage: lazarus autopsy <pkg|url>');
      const report = await autopsy(q);
      const id = newRunId();
      const path = values.run ? resolve(values.run) : runLogPath(root, report.pkg, id);
      const v = report.latestVersion.ok ? report.latestVersion.value : '0.0.0';
      await createRunLog(path, { id, pkg: report.pkg, originalVersion: v, revivedVersion: v, autopsy: report });
      await appendEvent(path, { bot: 'coroner', action: 'autopsy', status: 'ok', via: viaOf(), summary: `Vitals ${report.vitals.score}/100, cause of death: ${report.causeOfDeath}`, artifacts: [{ kind: 'report', path: rel(path) }] });
      out({ runPath: path, pkg: report.pkg, score: report.vitals.score, cause: report.causeOfDeath, evidence: report.evidence });
      break;
    }
    case 'event': {
      const bot = botSchema.parse(need('bot'));
      const status = need('status') as RunEvent['status'];
      const artifacts = (values.artifact ?? []).map((a) => {
        const [kind, ...r] = a.split('='); const v = r.join('=');
        return { kind: kind as 'spec', ...(/^https?:/.test(v) ? { url: v } : { path: v }) };
      });
      const log = await appendEvent(resolve(need('run')), { bot, action: need('action'), status, summary: need('summary'), via: viaOf(values.via), ...(artifacts.length ? { artifacts } : {}) });
      out({ events: log.events.length });
      break;
    }
    case 'set-version': { await setRevivedVersion(resolve(need('run')), need('version')); out({ ok: true }); break; }
    case 'exorcise': {
      const runPath = resolve(need('run'));
      const mod = await import(pathToFileURL(resolve(need('config'))).href);
      const cfg = (mod.default ?? mod.config) as Omit<ExorciseOptions, 'numRuns'> & { numRuns?: number };
      const numRuns = values.runs ? Number(values.runs) : cfg.numRuns ?? 1000;
      await appendEvent(runPath, { bot: 'exorcist', action: 'exorcise', status: 'started', via: viaOf(), summary: `Differential test, seed ${cfg.seed}, ${numRuns} runs per function` });
      const result = await exorcise({ ...cfg, numRuns });
      await setExorcism(runPath, result);
      const c = result.counts;
      await appendEvent(runPath, { bot: 'exorcist', action: 'exorcise', status: result.verdict === 'equivalent' ? 'ok' : 'failed', via: viaOf(),
        summary: `${result.verdict}: ${result.totalRuns} inputs, ${c.equivalentInputs} equivalent, ${c.declaredDivergences} declared, ${c.undeclaredDivergences} undeclared`, artifacts: [{ kind: 'test', path: rel(runPath) }] });
      out({ verdict: result.verdict, totalRuns: result.totalRuns, counts: c, functions: result.functions.map((f) => ({ name: f.name, status: f.status, numRuns: f.numRuns, skipReason: f.skipReason })) });
      if (result.verdict !== 'equivalent') process.exitCode = 3;
      break;
    }
    case 'certify': {
      const runPath = resolve(need('run'));
      const log = await readRunLog(runPath);
      const inputPath = resolve(need('input'));
      const input = JSON.parse(await readFile(inputPath, 'utf8')) as Omit<CertifyInput, 'afterVitals'> & { afterVitals?: number };
      // Real evidence recorded later by `lazarus ci` / `lazarus link` overrides the local-only claims.
      const dir = dirname(inputPath);
      const readOpt = async (f: string) => (existsSync(resolvePath(dir, f)) ? JSON.parse(await readFile(resolvePath(dir, f), 'utf8')) : undefined);
      const ciResult = await readOpt('ci-result.json');
      const links = await readOpt('links.json');
      if (ciResult) { input.ci = ciResult; input.build = { ...input.build, after: buildFromConclusion(ciResult.conclusion) }; }
      if (links?.fork) input.fork = { url: links.fork };
      if (links?.pr) input.pr = { url: links.pr, state: links.prState ?? 'draft' };
      const now = new Date();
      // Projection: the registry cannot change until the maintainer publishes, so assume fresh publish and commit dates.
      const afterVitals = input.afterVitals ?? computeVitals({
        lastCommit: { ok: true, value: now.toISOString() }, lastPublish: { ok: true, value: now.toISOString() }, deprecated: { ok: true, value: false },
        archived: { ok: true, value: false }, ciStatus: { ok: true, value: 'passing' }, dependencies: { ok: true, value: [] },
        cves: { ok: true, value: (input.afterCves ?? []).map((id) => ({ id, severity: 'UNKNOWN' as const, summary: '' })) },
      }, now).vitals.score;
      const cert = buildCertificate(log, { ...input, afterVitals, now });
      const outPath = runPath.replace(/\.json$/, '.certificate.json');
      await writeFile(outPath, JSON.stringify(cert, null, 2) + '\n');
      await appendEvent(runPath, { bot: 'exorcist', action: 'certificate', status: 'ok', via: 'tool', summary: `Certificate issued: ${cert.equivalence.equivalentInputs} equivalent, ${cert.equivalence.declaredDivergences} declared, ${cert.equivalence.undeclaredDivergences} undeclared`, artifacts: [{ kind: 'report', path: rel(outPath) }] });
      out_(cert);
      break;
    }
    case 'link': {
      const runPath = resolve(need('run'));
      const log = await readRunLog(runPath);
      requireApproval(log);
      const file = resolvePath(runPath.replace(/\.json$/, ''), 'links.json');
      const prev = existsSync(file) ? JSON.parse(await readFile(file, 'utf8')) : {};
      const next = { ...prev, ...(values.fork ? { fork: values.fork } : {}), ...(values.pr ? { pr: values.pr, prState: values['pr-state'] ?? 'draft' } : {}) };
      await writeFile(file, JSON.stringify(next, null, 2) + '\n');
      await appendEvent(runPath, { bot: 'undertaker', action: 'link', status: 'ok', via: 'tool', summary: `Recorded ${[values.fork && 'fork', values.pr && 'draft PR'].filter(Boolean).join(' and ')}`, artifacts: [...(values.fork ? [{ kind: 'pr' as const, url: values.fork }] : []), ...(values.pr ? [{ kind: 'pr' as const, url: values.pr }] : [])] });
      out(next);
      break;
    }
    case 'ci': {
      const runPath = resolve(need('run'));
      const log = await readRunLog(runPath);
      requireApproval(log); // enforced here too: this command calls gh on the Undertaker's behalf
      const repo = assertRepo(need('repo')); const branch = assertBranch(need('branch'));
      const gh = promisify(execFile);
      const sha = (await gh('gh', ['api', `repos/${repo}/branches/${branch}`, '--jq', '.commit.sha'])).stdout.trim();
      await appendEvent(runPath, { bot: 'undertaker', action: 'ci', status: 'started', via: 'tool', summary: `Enabling GitHub Actions on ${repo} and waiting for CI on ${sha.slice(0, 7)}` });
      await enableForkActions(repo);
      await dispatchCi(repo, branch);
      const result = await waitForCi(repo, branch, sha);
      const file = resolvePath(runPath.replace(/\.json$/, ''), 'ci-result.json');
      await writeFile(file, JSON.stringify({ provider: 'github-actions', ...result }, null, 2) + '\n');
      const green = result.conclusion === 'success';
      await appendEvent(runPath, { bot: 'undertaker', action: 'ci', status: green ? 'ok' : 'failed', via: 'tool', summary: `GitHub Actions on the fork: ${result.conclusion} (${result.jobs.map((j) => `${j.name}: ${j.conclusion}`).join(', ')})`, artifacts: [{ kind: 'test', url: result.url }] });
      out({ conclusion: result.conclusion, url: result.url, next: green ? 'run: pnpm lazarus certify --run <log> --input <dir>/certify-input.json' : 'CI is not green: the certificate is NOT updated' });
      if (!green) process.exitCode = 3;
      break;
    }
    case 'collect-specs': {
      const runPath = resolve(need('run'));
      const from = resolve(need('from'));
      const log = await readRunLog(runPath);
      const dest = resolvePath(runPath.replace(/\.json$/, ''), 'specs');
      const { mkdir, readdir, copyFile } = await import('node:fs/promises');
      await mkdir(dest, { recursive: true });
      const files = (await readdir(from)).filter((f) => f.endsWith('.md'));
      if (files.length === 0) throw new LazarusError('NOT_FOUND', `No .md specs in ${from}`);
      for (const f of files) await copyFile(resolvePath(from, f), resolvePath(dest, f));
      await appendEvent(runPath, { bot: 'medium', action: 'collect-specs', status: 'ok', via: viaOf(), summary: `Collected ${files.length} spec files for ${log.pkg}`, artifacts: files.map((f) => ({ kind: 'spec' as const, path: rel(resolvePath(dest, f)) })) });
      out({ dest, files });
      break;
    }
    case 'approve': {
      const log = await recordApproval(resolve(need('run')), { by: need('by'), confirmedPkg: need('confirm') });
      out({ approved: log.approval });
      break;
    }
    case 'show': { out(await readRunLog(resolve(need('run')))); break; }
    default:
      console.error('Commands: autopsy, event, set-version, exorcise, approve, show');
      process.exitCode = 2;
  }
}

main().catch((e) => {
  console.error(e instanceof LazarusError ? `${e.code}: ${e.message}` : e);
  process.exitCode = 1;
});
