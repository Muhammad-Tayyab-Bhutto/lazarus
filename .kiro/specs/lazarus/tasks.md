# Tasks: LAZARUS MVP (5-day plan)

Legend: **[PBT]** = gets a fast-check property test. **[DC]** = demo-critical.
Day 1 = Sun Nov 29, Day 5 = Thu Dec 3. Dec 4 morning = submit by 12:00 PT (buffer before 2 pm).

## Day 1 — Foundation + live autopsy [DC]
- [x] 1.1 Scaffold pnpm workspace (`apps/web`, `packages/core`, `packages/mcp`), TS strict, vitest + fast-check, MIT LICENSE, README stub, KIRO_USAGE.md, THIRD_PARTY.md. Ensure `.kiro` not gitignored.
- [x] 1.2 `types.ts` + zod schemas for AutopsyReport, RunLog, ExorcismResult, Certificate. **[PBT]** generated valid logs parse.
- [x] 1.3 `parseInput` (R1.1–1.2). **[PBT]** never throws; normalized output re-parses to itself.
- [x] 1.4 `http.ts`: timeout, retry, cache, typed errors (R2.3, 2.4, 2.6).
- [x] 1.5 Clients: npm registry, downloads, GitHub (repo, commits, CI), osv.dev. Fixture-based tests.
- [x] 1.6 `computeVitals` + cause of death. **[PBT]** bounds, monotonicity.
- [x] 1.7 `autopsy()` orchestrator with `allSettled`; `/api/autopsy`.

## Day 2 — Dashboard slab + design [DC]
- [x] 2.1 Tailwind theme from design-system.md, fonts, scanlines, focus states.
- [x] 2.2 Heartbeat SVG component (flatline / pulse / reduced-motion).
- [x] 2.3 Intake page + error states (R1).
- [x] 2.4 Slab page: vitals, cause, CVEs, deps, downloads, unknown fields (R3).
- [ ] 2.5 Deploy to Vercel early; verify live autopsy on 5 diverse packages. **Gate: hosted URL works.**
- [x] 2.6 **Pick targets:** Coroner ranking done. Targets: `object-path` (primary), `lodash.set` (CVE-2020-8203 story, uses divergence contract), `querystring` (stretch, Day 4 only if both are certified).

## Day 3 — Exorcist + first real resurrection [DC]
- [x] 3.0 Divergence contract: types + zod, `matchesPredicate`, `classify`, reference registry, `withContract` attack generators (R11). **[PBT]** classification total and exclusive; equal outcomes never diverge; predicate recognizes dotted/bracket/array forms; no-contract means every divergence undeclared; counts sum to total; generators always produce in-class inputs.
- [x] 3.1 Child-process loader + stdio RPC for original/revived.
- [x] 3.2 `outcomeEquals`. **[PBT]** reflexive, symmetric, detects injected difference.
- [x] 3.3 Differential runner with fast-check, seed, shrinking, skip logic (R5, R11): three counts, prototype snapshot/restore. **[PBT]** self-vs-self always equivalent; mutated copy always diverges; a copy with a declared fix only diverges inside the class.
- [ ] 3.4 Run-log writer + `runs/` layout.
- [ ] 3.5 Custom agents (5) in `.kiro/agents/` with scoped tools. Medium output specs verified.
- [ ] 3.6 **Resurrection #1** end-to-end locally. Commit run log. Fork/PR link.
- [ ] 3.7 Hook: PostFileSave `packages/core/src/exorcist/**` → run exorcist tests.

## Day 4 — Replay, certificate, second resurrection [DC]
- [ ] 4.1 `/run/[pkg]/[id]` timeline replay with diffs/specs/tests (R6).
- [ ] 4.2 Exorcism panel with counters and pulse transition.
- [ ] 4.3 `buildCertificate`. **[PBT]** throws unless `equivalent` and `undeclaredDivergences === 0`; cvesClosed ⊆ before.cves; `publish` always `available-after-approval`.
- [ ] 4.4 Certificate page (three counts prominent, contract + blocked-attack example, static npm publish line) + Approve dialog with typed-name confirmation; `/api/approve` demo-mode (R7).
- [ ] 4.5 **Resurrection #2** (+ #3 if time). Real PRs/forks.
- [ ] 4.6 Hooks: new run log → regenerate fixtures; manual `/resurrect <pkg>`; docs sync.
- [ ] 4.7 Rate-limit/invalid-input hardening pass (private repo, huge package, 404).

## Day 5 — Kiro surface, docs, polish, submission
- [ ] 5.1 MCP: `packages/mcp` exposing `autopsy`, `exorcise`, `certify`; add GitHub MCP config.
- [ ] 5.2 Kiro Power `powers/lazarus/POWER.md` + install instructions.
- [ ] 5.3 README: local crew setup, Crew bots, Undertaker approval gate. Complete KIRO_USAGE.md and THIRD_PARTY.md.
- [ ] 5.4 Accessibility + responsive + Lighthouse pass.
- [ ] 5.5 Record 2:45 demo video (script prompt), upload.
- [ ] 5.6 Devpost write-up. Verify: public repo, license in About, `.kiro` present, hosted URL, video public. **Submit by Dec 4, 12:00 PT.**

## Cut order (if behind)
1. Third resurrection, Power packaging polish, scheduled Coroner.
2. Custom MCP server (keep GitHub MCP config only).
3. Hooks (b) and (d), keep (a) and (c).
4. Live timeline streaming (replay only).
5. Never cut: live autopsy, exorcist equivalence proof, 2 real resurrections, certificate, `.kiro` artifacts.
