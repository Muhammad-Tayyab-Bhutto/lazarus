#!/usr/bin/env tsx
// LAZARUS command line: the glue the Kiro agents call (via shell) to read/write the run log.
//   lazarus autopsy <pkg|url> [--root DIR] [--run PATH]
//   lazarus event --run PATH --bot BOT --action A --status S --summary TEXT [--via kiro-agent|ide-chat|tool] [--artifact kind=path-or-url]...
//   lazarus set-version --run PATH --version V
//   lazarus exorcise --run PATH --config FILE [--runs N]
//   lazarus certify --run PATH --input FILE.json     (writes <run>.certificate.json; refuses unless equivalent)
//   lazarus approve --run PATH --by NAME --confirm PKG     (human only; agents must not call this)
import { existsSync } from 'node:fs';
import { dirname, resolve as resolvePath } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { readFile, writeFile } from 'node:fs/promises';
import { autopsy } from './autopsy/autopsy';
import { computeVitals } from './autopsy/vitals';
import { buildCertificate, type CertifyInput } from './certificate/certificate';
import { LazarusError } from './errors';
import { exorcise, type ExorciseOptions } from './exorcist';
import { appendEvent, createRunLog, newRunId, readRunLog, recordApproval, runLogPath, setExorcism, setRevivedVersion } from './runlog';
import { botSchema, type RunEvent } from './schemas';

// `pnpm exec` changes cwd to the package; INIT_CWD is where the user (or agent) actually ran the command.
const BASE = process.env.INIT_CWD ?? process.cwd();
const resolve = (p: string) => resolvePath(BASE, p);
function repoRoot(from: string): string {
  for (let d = from; ; d = dirname(d)) { if (existsSync(resolvePath(d, 'pnpm-workspace.yaml')) || dirname(d) === d) return d; }
}

const [cmd, ...rest] = process.argv.slice(2);
const { values, positionals } = parseArgs({
  args: rest, allowPositionals: true,
  options: { root: { type: 'string' }, run: { type: 'string' }, bot: { type: 'string' }, action: { type: 'string' }, status: { type: 'string' }, summary: { type: 'string' },
    artifact: { type: 'string', multiple: true }, via: { type: 'string' }, version: { type: 'string' }, config: { type: 'string' }, input: { type: 'string' }, runs: { type: 'string' }, by: { type: 'string' }, confirm: { type: 'string' } },
});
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
      await appendEvent(path, { bot: 'coroner', action: 'autopsy', status: 'ok', summary: `Vitals ${report.vitals.score}/100, cause of death: ${report.causeOfDeath}`, artifacts: [{ kind: 'report', path }] });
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
      const log = await appendEvent(resolve(need('run')), { bot, action: need('action'), status, summary: need('summary'), ...(values.via ? { via: values.via as RunEvent['via'] } : {}), ...(artifacts.length ? { artifacts } : {}) });
      out({ events: log.events.length });
      break;
    }
    case 'set-version': { await setRevivedVersion(resolve(need('run')), need('version')); out({ ok: true }); break; }
    case 'exorcise': {
      const runPath = resolve(need('run'));
      const mod = await import(pathToFileURL(resolve(need('config'))).href);
      const cfg = (mod.default ?? mod.config) as Omit<ExorciseOptions, 'numRuns'> & { numRuns?: number };
      const numRuns = values.runs ? Number(values.runs) : cfg.numRuns ?? 1000;
      await appendEvent(runPath, { bot: 'exorcist', action: 'exorcise', status: 'started', summary: `Differential test, seed ${cfg.seed}, ${numRuns} runs per function` });
      const result = await exorcise({ ...cfg, numRuns });
      await setExorcism(runPath, result);
      const c = result.counts;
      await appendEvent(runPath, { bot: 'exorcist', action: 'exorcise', status: result.verdict === 'equivalent' ? 'ok' : 'failed',
        summary: `${result.verdict}: ${result.totalRuns} inputs, ${c.equivalentInputs} equivalent, ${c.declaredDivergences} declared, ${c.undeclaredDivergences} undeclared`, artifacts: [{ kind: 'test', path: runPath }] });
      out({ verdict: result.verdict, totalRuns: result.totalRuns, counts: c, functions: result.functions.map((f) => ({ name: f.name, status: f.status, numRuns: f.numRuns, skipReason: f.skipReason })) });
      if (result.verdict !== 'equivalent') process.exitCode = 3;
      break;
    }
    case 'certify': {
      const runPath = resolve(need('run'));
      const log = await readRunLog(runPath);
      const input = JSON.parse(await readFile(resolve(need('input')), 'utf8')) as Omit<CertifyInput, 'afterVitals'> & { afterVitals?: number };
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
      await appendEvent(runPath, { bot: 'exorcist', action: 'certificate', status: 'ok', via: 'tool', summary: `Certificate issued: ${cert.equivalence.equivalentInputs} equivalent, ${cert.equivalence.declaredDivergences} declared, ${cert.equivalence.undeclaredDivergences} undeclared`, artifacts: [{ kind: 'report', path: outPath }] });
      out_(cert);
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
