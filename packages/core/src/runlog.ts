import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { LazarusError } from './errors';
import { runLogSchema, type AutopsyReport, type ExorcismResult, type RunEvent, type RunLog } from './schemas';

/** `@scope/name` -> `@scope__name` so a package maps to one directory. */
export const pkgSlug = (pkg: string) => pkg.replace('/', '__');

export const runLogPath = (root: string, pkg: string, id: string) => join(root, 'runs', pkgSlug(pkg), `${id}.json`);

export const newRunId = (d = new Date()) => d.toISOString().replace(/[:.]/g, '-');

export function parseRunLog(raw: unknown): RunLog {
  const r = runLogSchema.safeParse(raw);
  if (!r.success) {
    const issue = r.error.issues[0];
    throw new LazarusError('INVALID_RUNLOG', `Invalid run log at "${issue?.path.join('.') || '(root)'}": ${issue?.message}`);
  }
  return r.data;
}

export async function readRunLog(path: string): Promise<RunLog> {
  let text: string;
  try { text = await readFile(path, 'utf8'); } catch { throw new LazarusError('NOT_FOUND', `Run log not found: ${path}`); }
  try { return parseRunLog(JSON.parse(text)); }
  catch (e) { if (e instanceof LazarusError) throw e; throw new LazarusError('INVALID_RUNLOG', 'Run log is not valid JSON'); }
}

async function writeAtomic(path: string, log: RunLog) {
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.tmp-${process.pid}`;
  await writeFile(tmp, JSON.stringify(parseRunLog(log), null, 2) + '\n'); // never persist an invalid log
  await rename(tmp, path);
}

export async function createRunLog(path: string, init: { id: string; pkg: string; originalVersion: string; revivedVersion: string; autopsy: AutopsyReport; now?: Date }): Promise<RunLog> {
  const log: RunLog = {
    schema: 1, id: init.id, pkg: init.pkg, originalVersion: init.originalVersion, revivedVersion: init.revivedVersion,
    startedAt: (init.now ?? new Date()).toISOString(), events: [], autopsy: init.autopsy,
  };
  await writeAtomic(path, log);
  return log;
}

/** Append-only: existing events are never modified or reordered. */
export async function appendEvent(path: string, event: Omit<RunEvent, 'ts'> & { ts?: string }): Promise<RunLog> {
  const log = await readRunLog(path);
  log.events.push({ ...event, ts: event.ts ?? new Date().toISOString() });
  await writeAtomic(path, log);
  return log;
}

export async function setExorcism(path: string, exorcism: ExorcismResult): Promise<RunLog> {
  const log = await readRunLog(path);
  log.exorcism = exorcism;
  await writeAtomic(path, log);
  return log;
}

export async function setRevivedVersion(path: string, revivedVersion: string): Promise<RunLog> {
  const log = await readRunLog(path);
  log.revivedVersion = revivedVersion;
  await writeAtomic(path, log);
  return log;
}

/** Records a human approval. The Undertaker refuses to act unless this exists (R4.4). */
export async function recordApproval(path: string, a: { by: string; confirmedPkg: string; now?: Date }): Promise<RunLog> {
  const log = await readRunLog(path);
  if (a.confirmedPkg !== log.pkg) throw new LazarusError('BAD_INPUT', `Confirmation "${a.confirmedPkg}" does not match package "${log.pkg}"`);
  if (log.exorcism?.verdict !== 'equivalent') throw new LazarusError('BAD_INPUT', 'Cannot approve: exorcism verdict is not "equivalent"');
  log.approval = { by: a.by, at: (a.now ?? new Date()).toISOString(), confirmedPkg: a.confirmedPkg };
  await writeAtomic(path, log);
  return log;
}

export async function listRunIds(root: string, pkg: string): Promise<string[]> {
  try {
    return (await readdir(join(root, 'runs', pkgSlug(pkg)))).filter((f) => /^[^.]+\.json$/.test(f)).map((f) => f.replace(/\.json$/, '')).sort();
  } catch { return []; }
}
