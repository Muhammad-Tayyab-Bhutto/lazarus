import Link from 'next/link';
import { Heartbeat } from './components/Heartbeat';
import { IntakeForm } from './components/IntakeForm';

const examples = ['left-pad', 'request', 'moment', 'node-uuid'];

export default function Home() {
  return (
    <main className="space-y-10 pt-8">
      <section className="space-y-4">
        <p className="font-mono text-sm tracking-widest text-monitor">THE MORGUE</p>
        <h1 className="font-display text-4xl font-extrabold leading-tight sm:text-6xl">Your app depends on code whose maintainer is gone.</h1>
        <p className="max-w-2xl text-lg text-bone/90">LAZARUS brings it back, and proves it. A crew of Kiro bots performs the autopsy, the séance, the surgery and the exorcism. Nothing ships until the revived code is proven equivalent and a human approves.</p>
      </section>
      <Heartbeat state="flatline" />
      <section aria-labelledby="intake" className="rounded border border-line bg-surface p-5">
        <h2 id="intake" className="mb-4 font-display text-2xl">Intake</h2>
        <IntakeForm />
        <p className="mt-4 font-mono text-sm text-muted">
          Try:{' '}
          {examples.map((e, i) => (
            <span key={e}>
              <Link href={`/slab/${e}`} className="text-bone underline decoration-line underline-offset-4 hover:text-monitor">{e}</Link>
              {i < examples.length - 1 ? ', ' : ''}
            </span>
          ))}
        </p>
      </section>
    </main>
  );
}
