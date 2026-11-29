import Link from 'next/link';
import { autopsy, LazarusError, type AutopsyReport, type Field } from '@lazarus/core';
import { Heartbeat } from '../../components/Heartbeat';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const CAUSE_TEXT: Record<AutopsyReport['causeOfDeath'], string> = {
  abandoned: 'Abandoned', deprecated: 'Deprecated', vulnerable: 'Vulnerable',
  'build-broken': 'Build broken', 'stale-deps': 'Stale dependencies', alive: 'Alive',
};
const SEV_STYLE: Record<string, string> = {
  CRITICAL: 'border-blood-deep text-blood', HIGH: 'border-blood-deep text-blood',
  MODERATE: 'border-line text-bone', LOW: 'border-line text-muted', UNKNOWN: 'border-line text-muted',
};

function decode(parts: string[]) {
  try { return parts.map(decodeURIComponent).join('/'); } catch { return parts.join('/'); }
}

function Unknown({ reason }: { reason: string }) {
  return <span className="text-muted" title={reason}>unknown <span className="text-sm">({reason})</span></span>;
}
function Val<T>({ f, render }: { f: Field<T>; render: (v: T) => React.ReactNode }) {
  return f.ok ? <>{render(f.value)}</> : <Unknown reason={f.reason} />;
}
const ago = (iso: string) => {
  const d = new Date(iso);
  const days = Math.max(0, Math.floor((Date.now() - d.getTime()) / 864e5));
  const months = Math.round(days / 30.44);
  const rel = days < 1 ? 'today' : days < 45 ? `${days} day${days === 1 ? '' : 's'} ago` : months >= 24 ? `${(months / 12).toFixed(1)} years ago` : `${months} months ago`;
  return `${d.toISOString().slice(0, 10)} (${rel})`;
};

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded border border-line bg-surface p-4">
      <dt className="font-mono text-xs uppercase tracking-widest text-muted">{label}</dt>
      <dd className="mt-1 font-mono text-bone">{children}</dd>
    </div>
  );
}

function ErrorPanel({ code, message, query }: { code: string; message: string; query: string }) {
  const title = code === 'NOT_FOUND' ? 'No body found' : code === 'PRIVATE' ? 'This body is sealed (private)' : code === 'RATE_LIMITED' ? 'The morgue is overloaded' : code === 'BAD_INPUT' ? "That doesn't look like a package" : 'The autopsy failed';
  return (
    <main className="space-y-4 pt-8">
      <Heartbeat state="flatline" label="No signal" />
      <h1 className="font-display text-3xl font-extrabold">{title}</h1>
      <p role="alert" className="font-mono text-blood">{code}: {message}</p>
      <p className="font-mono text-sm text-muted">Query: {query}</p>
      <Link href="/" className="inline-block rounded border border-monitor px-4 py-2 font-mono text-monitor hover:bg-monitor hover:text-bg">Try another package</Link>
    </main>
  );
}

export default async function SlabPage({ params }: { params: Promise<{ q: string[] }> }) {
  const query = decode((await params).q);
  let r: AutopsyReport;
  try {
    r = await autopsy(query);
  } catch (e) {
    if (e instanceof LazarusError) return <ErrorPanel code={e.code} message={e.message} query={query} />;
    return <ErrorPanel code="UPSTREAM" message="Unexpected error during autopsy" query={query} />;
  }

  const dead = r.vitals.score < 50;
  const scoreColor = r.vitals.score < 50 ? 'text-blood' : 'text-monitor';
  const cves = r.cves.ok ? r.cves.value : [];
  const deps = r.dependencies.ok ? r.dependencies.value : [];

  return (
    <main className="space-y-8 pt-6">
      <header className="space-y-2">
        <p className="font-mono text-sm tracking-widest text-muted">SLAB · {r.generatedAt.slice(0, 10)}</p>
        <h1 className="break-all font-display text-4xl font-extrabold">{r.pkg}</h1>
        {r.repo && <p className="font-mono text-sm text-muted">github.com/{r.repo.owner}/{r.repo.name}</p>}
      </header>

      <section aria-label="Vital signs" className="rounded border border-line bg-surface p-5">
        <Heartbeat state={dead ? 'flatline' : 'pulse'} />
        <div className="mt-4 flex flex-wrap items-end gap-x-10 gap-y-3">
          <div>
            <p className="font-mono text-xs uppercase tracking-widest text-muted">Vital signs</p>
            <p className={`font-mono text-5xl font-bold ${scoreColor}`}>{r.vitals.score}<span className="text-xl text-muted">/100</span></p>
          </div>
          <div>
            <p className="font-mono text-xs uppercase tracking-widest text-muted">Cause of death</p>
            <p className="font-display text-3xl font-extrabold">{CAUSE_TEXT[r.causeOfDeath]}</p>
          </div>
        </div>
      </section>

      <section aria-labelledby="ev" className="space-y-3">
        <h2 id="ev" className="font-display text-2xl">Autopsy report</h2>
        <ul className="list-disc space-y-1 pl-6 marker:text-monitor">
          {r.evidence.map((e) => <li key={e}>{e}</li>)}
          {r.evidence.length === 0 && <li>No concerns found.</li>}
        </ul>
      </section>

      <section aria-labelledby="vit" className="space-y-3">
        <h2 id="vit" className="font-display text-2xl">Vitals</h2>
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Stat label="Latest version"><Val f={r.latestVersion} render={(v) => v} /></Stat>
          <Stat label="Last publish"><Val f={r.lastPublish} render={ago} /></Stat>
          <Stat label="Last commit"><Val f={r.lastCommit} render={ago} /></Stat>
          <Stat label="Weekly downloads"><Val f={r.weeklyDownloads} render={(n) => n.toLocaleString('en-US')} /></Stat>
          <Stat label="Deprecated"><Val f={r.deprecated} render={(b) => (b ? 'yes' : 'no')} /></Stat>
          <Stat label="Archived"><Val f={r.archived} render={(b) => (b ? 'yes' : 'no')} /></Stat>
          <Stat label="CI on default branch"><Val f={r.ciStatus} render={(s) => (s === 'none' ? 'no CI detected' : s)} /></Stat>
        </dl>
      </section>

      <section aria-labelledby="cve" className="space-y-3">
        <h2 id="cve" className="font-display text-2xl">Known vulnerabilities</h2>
        {!r.cves.ok ? <p className="font-mono"><Unknown reason={r.cves.reason} /></p>
          : cves.length === 0 ? <p className="font-mono text-muted">None reported by osv.dev for the latest version.</p>
          : (
            <ul className="space-y-2">
              {cves.map((c) => (
                <li key={c.id} className={`rounded border bg-surface p-3 ${SEV_STYLE[c.severity]}`}>
                  <p className="font-mono text-sm"><strong>{c.id}</strong> · {c.severity}{c.fixedIn ? ` · fixed in ${c.fixedIn}` : ''}</p>
                  {c.summary && <p className="mt-1 text-bone/90">{c.summary}</p>}
                </li>
              ))}
            </ul>
          )}
      </section>

      <section aria-labelledby="deps" className="space-y-3">
        <h2 id="deps" className="font-display text-2xl">Dependencies</h2>
        {!r.dependencies.ok ? <p className="font-mono"><Unknown reason={r.dependencies.reason} /></p>
          : deps.length === 0 ? <p className="font-mono text-muted">No runtime dependencies.</p>
          : (
            <div className="overflow-x-auto rounded border border-line">
              <table className="w-full min-w-[28rem] text-left font-mono text-sm">
                <caption className="sr-only">Direct dependencies and how far behind they are</caption>
                <thead className="bg-surface text-muted"><tr><th scope="col" className="p-3">Package</th><th scope="col" className="p-3">Declared</th><th scope="col" className="p-3">Latest</th><th scope="col" className="p-3">Majors behind</th></tr></thead>
                <tbody>
                  {deps.map((d) => (
                    <tr key={d.name} className="border-t border-line">
                      <th scope="row" className="p-3 font-normal">{d.name}</th><td className="p-3">{d.declared}</td><td className="p-3">{d.latest}</td>
                      <td className={`p-3 ${d.majorsBehind > 0 ? 'text-blood' : ''}`}>{d.majorsBehind}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </section>

      <p className="font-mono text-sm text-muted">Resurrection runs execute locally with the Kiro crew; recorded runs will appear here.</p>
    </main>
  );
}
