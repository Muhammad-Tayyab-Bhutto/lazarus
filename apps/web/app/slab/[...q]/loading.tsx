import { Heartbeat } from '../../components/Heartbeat';

export default function Loading() {
  return (
    <main className="space-y-6 pt-8" aria-busy="true">
      <p className="font-mono text-monitor" role="status">Autopsy in progress: querying GitHub, npm and osv.dev…</p>
      <Heartbeat state="pulse" label="Autopsy in progress" />
    </main>
  );
}
