# LAZARUS

**The open-source resurrection crew.** Your app depends on code whose maintainer is gone. LAZARUS brings it back, and proves it.

A crew of five Kiro agents (Coroner, Medium, Surgeon, Exorcist, Undertaker) takes a dead npm library, revives it, and proves with differential property-based testing that the revived version behaves exactly like the original, before anything ships. Principle: **propose, prove, approve.** Nothing is pushed, merged or published without a human approval, and LAZARUS never runs `npm publish`.

Built for Kiroween 2026 (Resurrection category). MIT licensed.

- Live dashboard ("The Morgue"): https://lazarus-iota.vercel.app (live autopsy of any npm package or GitHub repo, plus recorded resurrections)
- Example certificate: [object-path 0.11.8 → 0.12.0](https://lazarus-iota.vercel.app/cert/object-path/2026-11-29T20-04-18-639Z): 95,000 generated inputs, 0 divergences
- How Kiro was used, feature by feature: [KIRO_USAGE.md](KIRO_USAGE.md)

## The crew

| Bot | Job | Permissions |
|---|---|---|
| Coroner | Autopsy: last commit/publish, stale deps, CVEs (osv.dev), CI, downloads → cause of death and a 0 to 100 vital-signs score | read-only |
| Medium | Séance: reverse-engineers intent into Kiro specs and steering for the dead repo | writes only inside `.kiro/` |
| Surgeon | Upgrades, fixes CVEs, repairs the build | writes only in an isolated working copy, cannot push or publish |
| Exorcist | Differential property tests (fast-check): original(x) vs revived(x) on thousands of generated inputs, shrunk counterexamples | read-only on source |
| Undertaker | Certificate, fork and draft PR | gated: needs a recorded human approval |

Agents live in [`.kiro/agents/`](.kiro/agents), specs in [`.kiro/specs/`](.kiro/specs), steering in [`.kiro/steering/`](.kiro/steering), hooks in [`.kiro/hooks/`](.kiro/hooks).

## Intentional divergence contract

A security fix is allowed to change behavior on attack inputs, and nowhere else. A resurrection can declare a contract (advisory id, input predicate, expected new behavior). The certificate then shows three numbers: **equivalent inputs**, **declared divergences**, and **undeclared divergences (must be 0)**, plus one shrunk example of the blocked attack. A build that is still vulnerable in exactly the way the original is cannot be certified. See the story in [KIRO_USAGE.md](KIRO_USAGE.md).

## Run it locally

Requirements: Node 20+, pnpm 10, Git. The `gh` CLI for the Undertaker.

```bash
pnpm install
pnpm test                          # property tests, sandboxed differential runs, approval guard
pnpm --filter @lazarus/web dev     # dashboard on http://localhost:3000
pnpm lazarus autopsy left-pad      # live Coroner autopsy, writes runs/<pkg>/<id>.json
```

Optional: `GITHUB_TOKEN` (a token with no scopes is enough) raises GitHub API limits. `NODE_OPTIONS=--network-family-autoselection-attempt-timeout=5000` helps on slow networks.

Prepare and run a resurrection: `node scripts/prepare-target.mjs <pkg>@<version>`, then the agents in Kiro (IDE or Crew). Step-by-step Crew plan: [docs/CREW_RUNBOOK_LODASH_SET.md](docs/CREW_RUNBOOK_LODASH_SET.md). Approval is always a human command: `pnpm lazarus approve --run <log> --by <you> --confirm <pkg>`.

## Safety model

- The hosted app never executes target code and never writes to GitHub; "Approve & ship" there is demo-only.
- Locally, original and revived code run in separate `node --permission` workers (no network, no child processes, read-only filesystem).
- The Undertaker is gated three times: agent permission rules, a PreToolUse hook (`scripts/require-approval.mjs`), and checks in the CLI itself. `npm publish` is denied everywhere.

## Layout

`apps/web` dashboard · `packages/core` autopsy, exorcist, certificate, run log, CLI · `packages/core/targets` per-package harnesses · `runs/` recorded runs · `scripts/` helpers · `.kiro/` specs, steering, agents, hooks · [THIRD_PARTY.md](THIRD_PARTY.md)
