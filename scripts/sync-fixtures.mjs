#!/usr/bin/env node
// Copies recorded runs (logs, certificates, specs, patches) into apps/web/fixtures/runs so the hosted
// dashboard can replay them without touching the repo root at runtime. Run after any change under runs/.
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const src = resolve(root, 'runs');
const dest = resolve(root, 'apps/web/fixtures/runs');
if (!existsSync(src)) { console.error('no runs/ directory'); process.exit(1); }
rmSync(dest, { recursive: true, force: true });
mkdirSync(dest, { recursive: true });
cpSync(src, dest, { recursive: true, filter: (p) => !p.endsWith('.tmp') && !p.includes('.tmp-') });
console.log(`synced runs/ -> ${dest}`);
