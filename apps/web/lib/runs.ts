import 'server-only';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { certificateSchema, parseRunLog, LazarusError, type ResurrectionCertificate, type RunLog } from '@lazarus/core';

const ROOT = join(process.cwd(), 'fixtures', 'runs');
const SAFE = /^[A-Za-z0-9@_.-]+$/; // path segments only; blocks traversal

const safe = (s: string) => {
  if (!SAFE.test(s) || s.includes('..')) throw new LazarusError('BAD_INPUT', 'Invalid run reference');
  return s;
};

export async function loadRun(slug: string, id: string): Promise<RunLog> {
  const path = join(ROOT, safe(slug), `${safe(id)}.json`);
  let text: string;
  try { text = await readFile(path, 'utf8'); } catch { throw new LazarusError('NOT_FOUND', `No recorded run ${slug}/${id}`); }
  try { return parseRunLog(JSON.parse(text)); }
  catch (e) { if (e instanceof LazarusError) throw e; throw new LazarusError('INVALID_RUNLOG', 'Run log is not valid JSON'); }
}

export async function loadCertificate(slug: string, id: string): Promise<ResurrectionCertificate> {
  const path = join(ROOT, safe(slug), `${safe(id)}.certificate.json`);
  let text: string;
  try { text = await readFile(path, 'utf8'); } catch { throw new LazarusError('NOT_FOUND', `No certificate for ${slug}/${id}`); }
  const r = certificateSchema.safeParse(JSON.parse(text));
  if (!r.success) throw new LazarusError('INVALID_RUNLOG', `Invalid certificate at "${r.error.issues[0]?.path.join('.')}": ${r.error.issues[0]?.message}`);
  return r.data;
}

export async function listRuns(): Promise<{ slug: string; id: string; hasCertificate: boolean }[]> {
  const out: { slug: string; id: string; hasCertificate: boolean }[] = [];
  try {
    for (const slug of await readdir(ROOT)) {
      const files = await readdir(join(ROOT, slug), { withFileTypes: true });
      for (const f of files.filter((f) => f.isFile() && /^[^.]+\.json$/.test(f.name))) {
        const id = f.name.replace(/\.json$/, '');
        out.push({ slug, id, hasCertificate: files.some((x) => x.name === `${id}.certificate.json`) });
      }
    }
  } catch { /* no fixtures yet */ }
  return out;
}
