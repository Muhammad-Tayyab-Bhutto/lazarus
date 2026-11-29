import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import type { Outcome } from '../schemas';
import { decodeOutcome, encode } from './wire';

const HERE = dirname(fileURLToPath(import.meta.url));
const WORKER = resolve(HERE, 'worker.cjs');
const CODEC = resolve(HERE, 'codec.cjs');

export interface SideOptions {
  /** Directory or file that `require()` should load (the package root, or an entry file). */
  entry: string;
  /** Directory the sandbox may read. Defaults to the entry's directory (or the entry itself if a directory). */
  readRoot: string;
  timeoutMs?: number;
}

/** One sandboxed worker process loading exactly one version of the package. Separate module graph per side. */
export class Side {
  private proc!: ChildProcessWithoutNullStreams;
  private pending = new Map<number, (o: any) => void>();
  private nextId = 1;
  exports: string[] = [];

  constructor(private opts: SideOptions) {}

  async start(): Promise<void> {
    const { entry, readRoot } = this.opts;
    this.proc = spawn(
      process.execPath,
      ['--permission', `--allow-fs-read=${readRoot}`, `--allow-fs-read=${WORKER}`, `--allow-fs-read=${CODEC}`, WORKER, entry],
      { stdio: ['pipe', 'pipe', 'pipe'], env: { PATH: process.env.PATH ?? '', NODE_ENV: 'test' } },
    );
    this.proc.stderr.on('data', () => {});
    const ready = new Promise<void>((res, rej) => {
      const t = setTimeout(() => rej(new Error('worker did not start')), 15000);
      createInterface({ input: this.proc.stdout }).on('line', (line) => {
        const msg = JSON.parse(line);
        if (msg.ready) { this.exports = msg.exports; clearTimeout(t); res(); return; }
        this.pending.get(msg.id)?.(msg.outcome);
        this.pending.delete(msg.id);
      });
      this.proc.on('exit', () => { clearTimeout(t); for (const [, cb] of this.pending) cb({ kind: 'throw', name: 'WorkerExit', message: 'worker exited' }); this.pending.clear(); });
    });
    await ready;
  }

  call(fn: string, args: unknown[]): Promise<Outcome> {
    const id = this.nextId++;
    const timeoutMs = this.opts.timeoutMs ?? 5000;
    return new Promise<Outcome>((resolveCall) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        this.proc.kill('SIGKILL');
        // restart lazily so the run can continue
        this.start().finally(() => resolveCall({ kind: 'throw', name: 'Timeout', message: `call exceeded ${timeoutMs}ms` }));
      }, timeoutMs);
      this.pending.set(id, (w) => { clearTimeout(timer); resolveCall(decodeOutcome(w)); });
      this.proc.stdin.write(JSON.stringify({ id, fn, args: encode(args) }) + '\n');
    });
  }

  stop() { this.proc?.kill(); }
}
