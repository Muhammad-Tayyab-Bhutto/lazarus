import Link from 'next/link';
import { LazarusError } from '@lazarus/core';
import { Heartbeat } from '../../../components/Heartbeat';
import { ApproveDialog } from '../../../components/ApproveDialog';
import { loadCertificate } from '../../../../lib/runs';

export const dynamic = 'force-dynamic';

function Count({ label, value, tone, note }: { label: string; value: number; tone: 'good' | 'neutral'; note: string }) {
  return (
    <div className="rounded border border-line bg-surface p-5">
      <dt className="font-mono text-xs uppercase tracking-widest text-muted">{label}</dt>
      <dd className={`mt-1 font-mono text-4xl font-bold ${tone === 'good' ? 'text-monitor' : 'text-bone'}`}>{value.toLocaleString('en-US')}</dd>
      <p className="mt-1 text-sm text-muted">{note}</p>
    </div>
  );
}

const show = (v: unknown) => JSON.stringify(v, null, 1);

export default async function CertificatePage({ params }: { params: Promise<{ pkg: string; id: string }> }) {
  const { pkg: slug, id } = await params;
  let c;
  try { c = await loadCertificate(decodeURIComponent(slug), decodeURIComponent(id)); }
  catch (e) {
    const msg = e instanceof LazarusError ? e.message : 'Could not load the certificate';
    return (
      <main className="space-y-4 pt-8">
        <h1 className="font-display text-3xl font-extrabold">No certificate on file</h1>
        <p role="alert" className="font-mono text-blood">{msg}</p>
        <Link href="/" className="inline-block rounded border border-monitor px-4 py-2 font-mono text-monitor hover:bg-monitor hover:text-bg">Back to the Morgue</Link>
      </main>
    );
  }
  const eq = c.equivalence;
  const slugName = decodeURIComponent(slug);
  return (
    <main className="space-y-8 pt-6">
      <header className="space-y-2">
        <p className="font-mono text-sm tracking-widest text-monitor">RESURRECTION CERTIFICATE</p>
        <h1 className="break-all font-display text-4xl font-extrabold sm:text-5xl">{c.pkg}<span className="text-muted"> {c.before.version} → {c.after.version}</span></h1>
        <p className="font-mono text-sm text-muted">Issued {c.issuedAt.slice(0, 10)} · run {c.runId} · seed {eq.seed}</p>
      </header>

      <section aria-label="Proof of equivalence" className="space-y-4 rounded border border-line bg-surface p-5">
        <Heartbeat state="pulse" label="Pulse restored: revived code proven equivalent" />
        <h2 className="font-display text-2xl">Proven equivalent to the original</h2>
        <dl className="grid gap-3 sm:grid-cols-3">
          <Count label="Equivalent inputs" value={eq.equivalentInputs} tone="good" note="Original and revived returned identical results, errors and side effects." />
          <Count label="Declared divergences" value={eq.declaredDivergences} tone="neutral" note={eq.contract ? `Inside the declared class (${eq.contract.id}) and matching the expected new behavior.` : 'No divergence contract was declared for this resurrection.'} />
          <Count label="Undeclared divergences" value={eq.undeclaredDivergences} tone="good" note="Any difference outside the declared class. Must be zero to issue this certificate." />
        </dl>
        <p className="font-mono text-sm text-muted">{eq.totalRuns.toLocaleString('en-US')} generated inputs across {eq.functionsTested} functions ({eq.functionsSkipped} skipped), differential property-based testing with fast-check.</p>
      </section>

      {c.patch && (
        <section aria-labelledby="provenance" role="note" className="space-y-1 rounded border border-blood-deep bg-surface p-5">
          <h2 id="provenance" className="font-display text-2xl text-blood">This patch is ours, not an upstream release</h2>
          <p>{c.patch.statement}</p>
          <p className="font-mono text-sm text-muted">Advisory: {c.patch.cve}. Upstream release: none. Anyone installing the original package from npm is still exposed.</p>
        </section>
      )}

      {eq.contract && (
        <section aria-labelledby="contract" className="space-y-3">
          <h2 id="contract" className="font-display text-2xl">Intentional divergence contract: {eq.contract.id}</h2>
          <p>{eq.contract.description}</p>
          <p className="font-mono text-sm text-muted">Predicate: argument {eq.contract.predicate.arg} contains any of {eq.contract.predicate.segments.join(', ')}. Expected: {eq.contract.expected.description}</p>
          {eq.contractExample && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded border border-blood-deep bg-surface p-3"><p className="font-mono text-xs uppercase text-blood">Original (vulnerable)</p><pre className="overflow-x-auto font-mono text-sm">{show(eq.contractExample.original)}</pre></div>
              <div className="rounded border border-monitor bg-surface p-3"><p className="font-mono text-xs uppercase text-monitor">Revived (attack blocked)</p><pre className="overflow-x-auto font-mono text-sm">{show(eq.contractExample.revived)}</pre></div>
              <p className="font-mono text-sm text-muted sm:col-span-2">Shrunk attack input: <code>{show(eq.contractExample.input)}</code> ({eq.contractExample.shrinks} shrink steps)</p>
            </div>
          )}
        </section>
      )}

      <section aria-labelledby="ba" className="space-y-3">
        <h2 id="ba" className="font-display text-2xl">Before and after</h2>
        <div className="overflow-x-auto rounded border border-line">
          <table className="w-full min-w-[28rem] text-left font-mono text-sm">
            <caption className="sr-only">Before and after comparison</caption>
            <thead className="bg-surface text-muted"><tr><th scope="col" className="p-3"></th><th scope="col" className="p-3">Before</th><th scope="col" className="p-3">After</th></tr></thead>
            <tbody>
              <tr className="border-t border-line"><th scope="row" className="p-3 font-normal">Version</th><td className="p-3">{c.before.version}</td><td className="p-3">{c.after.version} <span className="text-muted">(proposed)</span></td></tr>
              <tr className="border-t border-line"><th scope="row" className="p-3 font-normal">Vital signs</th><td className="p-3 text-blood">{c.before.vitals}/100</td><td className="p-3 text-monitor">{c.after.vitals}/100 <span className="text-muted">(projected at publish)</span></td></tr>
              <tr className="border-t border-line"><th scope="row" className="p-3 font-normal">Package CVEs</th><td className="p-3">{c.before.cves.length ? c.before.cves.join(', ') : 'none'}</td><td className="p-3">{c.after.cves.length ? c.after.cves.join(', ') : 'none'}</td></tr>
              <tr className="border-t border-line"><th scope="row" className="p-3 font-normal">CVEs closed</th><td className="p-3" colSpan={2}>{c.cvesClosed.length ? c.cvesClosed.join(', ') : 'none (this package had no open advisory)'}</td></tr>
              {c.toolchain && <tr className="border-t border-line"><th scope="row" className="p-3 font-normal">Toolchain advisories</th><td className="p-3 text-blood">{c.toolchain.auditBefore.total} ({c.toolchain.auditBefore.critical} critical)</td><td className="p-3 text-monitor">{c.toolchain.auditAfter.total}</td></tr>}
              <tr className="border-t border-line"><th scope="row" className="p-3 font-normal">Build</th><td className="p-3">{c.before.build}</td><td className="p-3">{c.after.build} {c.ci ? <a className="text-monitor underline underline-offset-4" href={c.ci.url}>GitHub Actions: {c.ci.conclusion}</a> : <span className="text-muted">(local only, CI has not run yet)</span>}</td></tr>
              <tr className="border-t border-line"><th scope="row" className="p-3 font-normal">Outdated dependencies</th><td className="p-3">{c.before.outdatedDeps}</td><td className="p-3">{c.after.outdatedDeps}</td></tr>
            </tbody>
          </table>
        </div>
        {c.ci && <p className="font-mono text-sm text-muted">CI jobs on the fork (commit {c.ci.sha.slice(0, 7)}): {c.ci.jobs.map((j) => `${j.name}: ${j.conclusion}`).join(' · ')}</p>}
        {c.toolchain && <ul className="list-disc space-y-1 pl-6 marker:text-monitor">{c.toolchain.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
      </section>

      <section aria-labelledby="ship" className="space-y-4 rounded border border-line bg-surface p-5">
        <h2 id="ship" className="font-display text-2xl">Shipping</h2>
        <ol className="space-y-2 font-mono text-sm">
          <li><span className="text-monitor">✓</span> Proven equivalent (this certificate)</li>
          <li>{c.approved ? <span className="text-monitor">✓</span> : <span className="text-muted">○</span>} Human approval {c.approved ? 'recorded' : 'pending'}</li>
          <li>{c.fork ? <span className="text-monitor">✓</span> : <span className="text-muted">○</span>} Fork under approver's account{c.fork && <> · <a className="underline" href={c.fork.url}>{c.fork.url}</a></>}</li>
          <li>{c.pr ? <span className="text-monitor">✓</span> : <span className="text-muted">○</span>} Draft pull request upstream{c.pr && <> · <a className="underline" href={c.pr.url}>{c.pr.url}</a></>}</li>
          <li><span aria-hidden className="text-muted">🔒</span> npm publish: <strong>available after maintainer/owner approval</strong>. LAZARUS never publishes.</li>
        </ol>
        <div className="flex flex-wrap items-center gap-4">
          <ApproveDialog pkg={c.pkg} runId={c.runId} slug={slugName} version={c.after.version} />
        </div>
        <p className="font-mono text-xs text-muted">The hosted app records nothing. Approval is a local action: <code>pnpm lazarus approve</code>.</p>
      </section>
    </main>
  );
}
