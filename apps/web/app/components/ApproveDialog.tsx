'use client';
import { useRef, useState, type FormEvent } from 'react';

export function ApproveDialog({ pkg, runId, slug, version }: { pkg: string; runId: string; slug: string; version: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [typed, setTyped] = useState('');
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const matches = typed === pkg;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!matches) return;
    setBusy(true);
    try {
      const res = await fetch('/api/approve', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pkg, slug, runId, confirmedPkg: typed }) });
      const body = await res.json();
      setResult({ ok: res.ok, message: res.ok ? body.message : body.error?.message ?? 'Approval failed' });
    } catch {
      setResult({ ok: false, message: 'Network error' });
    } finally { setBusy(false); }
  }

  return (
    <>
      <button type="button" onClick={() => { setResult(null); setTyped(''); dialog.current?.showModal(); }}
        className="rounded border border-monitor px-6 py-3 font-mono text-monitor hover:bg-monitor hover:text-bg">
        Approve &amp; ship
      </button>
      <dialog ref={dialog} aria-labelledby="ap-title" className="m-auto w-[min(34rem,92vw)] rounded border border-line bg-surface p-6 text-bone backdrop:bg-black/70">
        <form onSubmit={submit} className="space-y-4">
          <h2 id="ap-title" className="font-display text-2xl">Approve &amp; ship {pkg}@{version}?</h2>
          <p>Approving authorizes the Undertaker, locally, to do exactly this:</p>
          <ul className="list-disc space-y-1 pl-6 marker:text-monitor">
            <li>fork the upstream repository under <em>your</em> GitHub account,</li>
            <li>push branch <code className="font-mono">lazarus/{slug}-resurrection</code> to your fork,</li>
            <li>open a <strong>draft</strong> pull request upstream if the repository is not archived.</li>
          </ul>
          <p className="text-muted">It will never merge, and never run <code className="font-mono">npm publish</code>. Publishing is available after maintainer/owner approval.</p>
          <label htmlFor="confirm" className="block font-mono text-sm text-muted">Type <strong className="text-bone">{pkg}</strong> to confirm</label>
          <input id="confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false}
            className="w-full rounded border border-line bg-bg px-3 py-2 font-mono text-bone" />
          {result && <p role="status" className={`font-mono text-sm ${result.ok ? 'text-monitor' : 'text-blood'}`}>{result.message}</p>}
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => dialog.current?.close()} className="rounded border border-line px-4 py-2 font-mono text-bone hover:border-bone">Close</button>
            <button type="submit" disabled={!matches || busy} className="rounded border border-monitor px-4 py-2 font-mono text-monitor enabled:hover:bg-monitor enabled:hover:text-bg disabled:opacity-40">
              {busy ? 'Recording…' : 'Record approval'}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
