# Tech
- TypeScript strict everywhere. Next.js App Router + Tailwind for web. pnpm workspaces.
- packages/core: autopsy, exorcist, certificate. Pure functions where possible; side effects at edges.
- External APIs: GitHub REST, registry.npmjs.org, api.npmjs.org/downloads, api.osv.dev. Always
  handle rate limits, timeouts and missing data; never crash the UI on an API failure.
- Tests: vitest + fast-check. Every pure function in core gets at least one property test.
- No secrets in code. Optional GITHUB_TOKEN via env.
- Prefer small, reviewable changes. Update KIRO_USAGE.md whenever a Kiro feature is used in a new way.
