#!/usr/bin/env node
// PreToolUse hook for the Undertaker. Exit 2 blocks the tool call and returns stderr to the agent.
// Gated commands: gh repo fork, gh repo create, git push, gh pr create. Allowed only if the newest run log has an approval
// recorded by a human and an `equivalent` exorcism verdict with zero undeclared divergences.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
const cmd = String(input.tool_input?.command ?? input.tool_input?.cmd ?? '');
const GATED = /\b(gh\s+repo\s+(fork|create)|gh\s+pr\s+create|git\s+(-C\s+\S+\s+)?push)\b/;
const FORBIDDEN = /\b(npm\s+(publish|login|token|dist-tag|deprecate)|gh\s+pr\s+merge|gh\s+release)\b|git\s+push\s+(--force|-f)\b/;

const deny = (msg) => { console.error(`BLOCKED by LAZARUS: ${msg}`); process.exit(2); };

if (FORBIDDEN.test(cmd)) deny('publishing, merging and force-pushing are never allowed. npm publish is available only to the maintainer/owner after approval.');
if (!GATED.test(cmd)) process.exit(0);

function newestRunLog(root) {
  let best;
  for (const dir of readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory())) {
    for (const f of readdirSync(join(root, dir.name)).filter((f) => f.endsWith('.json') && !f.includes('certificate'))) {
      const p = join(root, dir.name, f);
      const m = statSync(p).mtimeMs;
      if (!best || m > best.m) best = { p, m };
    }
  }
  return best?.p;
}

// Crew bots run in their own worktree/cwd, so locate runs/ from the script (or LAZARUS_ROOT), never from cwd.
const root = process.env.LAZARUS_ROOT ?? resolve(import.meta.dirname, '..');
const path = process.env.LAZARUS_RUN ?? newestRunLog(join(root, 'runs'));
if (!path) deny('no run log found.');
const log = JSON.parse(readFileSync(path, 'utf8'));
if (log.exorcism?.verdict !== 'equivalent' || log.exorcism?.counts?.undeclaredDivergences !== 0)
  deny(`exorcism verdict is "${log.exorcism?.verdict ?? 'missing'}" with ${log.exorcism?.counts?.undeclaredDivergences ?? '?'} undeclared divergences in ${path}.`);
if (!log.approval?.by || log.approval.confirmedPkg !== log.pkg)
  deny(`no human approval recorded in ${path}. A human must run: pnpm lazarus approve --run ${path} --by <name> --confirm ${log.pkg}`);
process.exit(0);
