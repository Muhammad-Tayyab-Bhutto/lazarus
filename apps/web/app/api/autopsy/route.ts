import { autopsy, httpStatusFor, LazarusError } from '@lazarus/core';

export const runtime = 'nodejs';
export const maxDuration = 30;

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get('q');
  if (!q) return Response.json({ error: { code: 'BAD_INPUT', message: 'Missing query parameter q' } }, { status: 400 });
  try {
    const report = await autopsy(q);
    return Response.json(report, { headers: { 'cache-control': 'public, s-maxage=3600, stale-while-revalidate=86400' } });
  } catch (e) {
    if (e instanceof LazarusError)
      return Response.json({ error: { code: e.code, message: e.message, ...(e.details?.resetAt ? { resetAt: e.details.resetAt } : {}) } }, { status: httpStatusFor(e.code) });
    return Response.json({ error: { code: 'UPSTREAM', message: 'Unexpected error during autopsy' } }, { status: 502 });
  }
}
