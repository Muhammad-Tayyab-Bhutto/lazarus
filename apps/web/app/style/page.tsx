import { Heartbeat } from '../components/Heartbeat';

export const metadata = { title: 'Style: The Morgue' };

const swatches = [
  ['bg', 'bg-bg border border-line'], ['surface', 'bg-surface'], ['monitor', 'bg-monitor'],
  ['bone', 'bg-bone'], ['blood', 'bg-blood'], ['muted', 'bg-muted'],
] as const;

export default function StylePage() {
  return (
    <main className="space-y-10 py-6">
      <h1 className="font-display text-4xl font-extrabold">Style: The Morgue</h1>
      <section aria-labelledby="hb" className="space-y-4">
        <h2 id="hb" className="font-display text-2xl">Heartbeat</h2>
        <div className="rounded border border-line bg-surface p-4">
          <p className="font-mono text-sm text-muted">flatline</p>
          <Heartbeat state="flatline" />
        </div>
        <div className="rounded border border-line bg-surface p-4">
          <p className="font-mono text-sm text-monitor">pulse</p>
          <Heartbeat state="pulse" />
        </div>
      </section>
      <section aria-labelledby="pal" className="space-y-3">
        <h2 id="pal" className="font-display text-2xl">Palette</h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-6">
          {swatches.map(([n, c]) => (
            <li key={n} className="font-mono text-sm"><div className={`h-12 rounded ${c}`} />{n}</li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="ty" className="space-y-2">
        <h2 id="ty" className="font-display text-2xl">Type</h2>
        <p>Body text is 16px with generous leading, readable on near-black.</p>
        <p className="font-mono text-sm text-monitor">VITALS 20/100 · CAUSE: ABANDONED</p>
        <p className="font-mono text-sm text-blood">CVE-2020-0001 · HIGH</p>
        <button className="rounded border border-monitor px-4 py-2 font-mono text-sm text-monitor hover:bg-monitor hover:text-bg">Focus me</button>
      </section>
    </main>
  );
}
