#!/usr/bin/env bash
# Wrapper so agents (Crew bots run in their own worktree/cwd) can call the LAZARUS CLI from anywhere:
#   /abs/path/to/lazarus/scripts/lz.sh <command> [args]
# Always runs in the real checkout, so runs/ and .lazarus/ resolve to the same place for every bot.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export LAZARUS_ROOT="$ROOT"
export INIT_CWD="${LAZARUS_CALLER_CWD:-$PWD}"
cd "$ROOT"
exec pnpm --silent --filter @lazarus/core exec tsx src/cli.ts "$@"
