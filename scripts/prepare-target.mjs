#!/usr/bin/env node
// Prepares the isolated workspace for a resurrection (idempotent, no network except `npm pack`):
//   .lazarus/work/<pkg>/original/package   the pinned published tarball, never modified
//   .lazarus/work/<pkg>/revived            a copy under git, where the Surgeon works
// Usage: node scripts/prepare-target.mjs lodash.set@4.3.2
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const spec = process.argv[2];
if (!spec || !/^(@[a-z0-9~-][a-z0-9._~-]*\/)?[a-z0-9~-][a-z0-9._~-]*@\d+\.\d+\.\d+$/.test(spec)) {
  console.error('Usage: node scripts/prepare-target.mjs <pkg>@<exact-version>');
  process.exit(2);
}
const name = spec.slice(0, spec.lastIndexOf('@'));
const slug = name.replace('/', '__');
const base = resolve(import.meta.dirname, '..', '.lazarus', 'work', slug);
const original = resolve(base, 'original');
const revived = resolve(base, 'revived');
mkdirSync(original, { recursive: true });

if (!existsSync(resolve(original, 'package'))) {
  execFileSync('npm', ['pack', spec, '--ignore-scripts', '--registry', 'https://registry.npmjs.org'], { cwd: original, stdio: 'inherit' });
  const tgz = readdirSync(original).find((f) => f.endsWith('.tgz'));
  execFileSync('tar', ['-xzf', tgz, '-C', original]);
}
if (!existsSync(revived)) {
  cpSync(resolve(original, 'package'), revived, { recursive: true });
  const git = (...a) => execFileSync('git', ['-C', revived, ...a], { stdio: 'inherit' });
  git('init', '-q', '-b', 'lazarus/' + slug + '-resurrection');
  git('add', '-A');
  git('-c', 'user.name=LAZARUS', '-c', 'user.email=lazarus@users.noreply.github.com', 'commit', '-q', '-m', `baseline: ${spec} as published`);
}
console.log(JSON.stringify({ original: resolve(original, 'package'), revived }, null, 2));
