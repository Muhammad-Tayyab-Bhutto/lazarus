# Structure
```
.kiro/{specs,steering,agents,hooks,settings}   # never gitignored
apps/web/                 # Next.js dashboard "The Morgue"
packages/core/src/autopsy/       # GitHub, npm, downloads, osv clients + scoring
packages/core/src/exorcist/      # fast-check differential harness
packages/core/src/certificate/   # evidence JSON + rendering helpers
packages/mcp/             # small MCP server: autopsy, exorcise, certify
runs/<pkg>/<timestamp>.json      # recorded run logs (dashboard replays these)
powers/lazarus/           # packaged Kiro Power (POWER.md)
KIRO_USAGE.md, THIRD_PARTY.md, README.md, LICENSE (MIT)
```
- Shared types live in packages/core/src/types.ts; web imports from `@lazarus/core`.
- Core has no Next.js imports. Web has no direct third-party API calls; it goes through core.
