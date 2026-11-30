export const runtime = 'nodejs';

// Demo mode only. The hosted app never forks, pushes, opens PRs or publishes.
// Real approval is a local, human action: `pnpm lazarus approve --run <log> --by <name> --confirm <pkg>`.
export async function POST(req: Request) {
  let body: { pkg?: unknown; slug?: unknown; runId?: unknown; confirmedPkg?: unknown };
  try { body = await req.json(); } catch { return Response.json({ error: { code: 'BAD_INPUT', message: 'Invalid JSON body' } }, { status: 400 }); }
  const { pkg, slug, runId, confirmedPkg } = body;
  if (typeof pkg !== 'string' || typeof slug !== 'string' || typeof runId !== 'string' || typeof confirmedPkg !== 'string')
    return Response.json({ error: { code: 'BAD_INPUT', message: 'pkg, slug, runId and confirmedPkg are required strings' } }, { status: 400 });
  if (confirmedPkg !== pkg)
    return Response.json({ error: { code: 'BAD_INPUT', message: `Confirmation does not match "${pkg}"` } }, { status: 400 });
  return Response.json({
    mode: 'demo',
    recorded: false,
    message: `Demo mode: nothing was changed. To approve for real, run locally: pnpm lazarus approve --run runs/${slug}/${runId}.json --by <your-name> --confirm ${pkg}`,
  });
}
