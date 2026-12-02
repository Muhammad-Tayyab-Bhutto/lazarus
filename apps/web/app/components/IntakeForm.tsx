'use client';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { parseInput } from '@lazarus/core/client';
import { Heartbeat } from './Heartbeat';

export function IntakeForm() {
  const router = useRouter();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const r = parseInput(value);
    if (!r.ok) { setError(r.reason); return; }
    setError(null);
    setBusy(true);
    router.push(`/slab/${r.value.canonical.split('/').map(encodeURIComponent).join('/')}`);
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-3">
      <label htmlFor="q" className="block font-mono text-sm text-muted">Paste a GitHub URL or npm package name</label>
      <div className="flex flex-col gap-3 sm:flex-row">
        <input
          id="q" name="q" value={value} autoComplete="off" spellCheck={false}
          onChange={(e) => setValue(e.target.value)}
          aria-invalid={error ? true : undefined} aria-describedby={error ? 'q-err' : undefined}
          placeholder="left-pad  or  https://github.com/owner/repo"
          className="min-w-0 flex-1 rounded border border-line bg-surface px-4 py-3 font-mono text-bone placeholder:text-muted"
        />
        <button type="submit" disabled={busy} className="rounded border border-monitor px-6 py-3 font-mono text-monitor hover:bg-monitor hover:text-bg disabled:opacity-60">
          {busy ? 'Opening slab…' : 'Begin autopsy'}
        </button>
      </div>
      {busy && (
        <div role="status" className="space-y-1 pt-2">
          <p className="font-mono text-sm text-monitor">Autopsy in progress: querying GitHub, npm and osv.dev…</p>
          <Heartbeat state="pulse" label="Autopsy in progress" />
        </div>
      )}
      {error && <p id="q-err" role="alert" className="font-mono text-sm text-blood">{error}</p>}
    </form>
  );
}
