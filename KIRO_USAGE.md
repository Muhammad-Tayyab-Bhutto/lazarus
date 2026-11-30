# KIRO_USAGE

Running log of how each Kiro feature was used, why, and how it differed from vibe coding.

## Specs
- **What:** `.kiro/specs/lazarus/{requirements,design,tasks}.md` written first; code follows `tasks.md`.
- **Why:** The 5-day deadline needs a demo-critical ordering fixed up front.
- **Vs vibe coding:** Each task has a demo and a test; scope cuts were decided in advance (see "Cut order").

## Steering
- **What:** `.kiro/steering/{product,tech,structure,design-system}.md` always included; `exorcist.md` is `fileMatch` on `packages/core/src/exorcist/**`.
- **Why:** Keeps stack, design tokens and harness rules consistent across sessions.
- **Vs vibe coding:** Conventions don't have to be re-prompted each time.

## Task log
- Task 1: scaffolded pnpm workspace. Steering `tech.md` decided TS strict + vitest + fast-check, so no tool choices were re-discussed.
- Task 2 (schemas): zod schemas are the single source of truth; TS types come from `z.infer`. The design.md data shapes were implemented 1:1, so no drift between spec and code. PBT: generated RunLogs always parse. A flaky counterexample (fast-check generated `Infinity`) was caught by the property test and fixed in the generator.
- Task 3 (parseInput): requirements R1.1/R1.2 map directly to test cases. PBT: never throws, canonical output re-parses to itself (found nothing, but guards the idempotence of `.git` stripping).
- Task 4 (http + clients): R2.3/2.4/2.6 (timeout, rate limit, 1h cache) implemented in `http.ts`; stale cache is served on 429/5xx. Dev note: this machine's network needs `NODE_OPTIONS=--network-family-autoselection-attempt-timeout=5000` for Node fetch.
- Task 5 (vitals): scoring table from design.md. PBT: bounds 0..100, monotonic in staleness and CVEs. left-pad scores 20.
- Task 6 (autopsy + API): `Promise.allSettled`-style degradation tested with injected fetch. `GET /api/autopsy?q=` verified with curl: full report, 400 BAD_INPUT, 404 NOT_FOUND.
- Task 7 (theme + Heartbeat): `design-system.md` steering supplied exact tokens; two were adjusted for WCAG AA (blood `#E0584A`, muted `#8A958F`), documented in `globals.css`. Heartbeat is CSS-only and static under `prefers-reduced-motion`. Verified by headless-Chrome screenshot. The spec's flatline threshold (score < 20) was changed to < 50 in requirements.md after real data (left-pad scores 20).
- Task 8 (Intake + Slab): `@lazarus/core/client` is a browser-safe entry so the intake form can validate with the same `parseInput` as the server. Slab renders every `Field` failure as "unknown (reason)" per R3.4. Verified against live left-pad data.
- Fault injection (R2.3/R3.4): `LAZARUS_DISABLE_SOURCES=osv,downloads,github` forces a source to fail. A live e2e test (`pnpm --filter @lazarus/web test:e2e`, needs a build and network) starts `next start` with osv disabled and asserts the API returns 200 with `cves.ok=false` and the slab shows "unknown (osv.dev disabled...)" instead of crashing.
- Coroner ranking: run outside the repo (/tmp) as a read-only script. Candidate tarballs are fetched with `npm pack --ignore-scripts` and loaded only under `node --permission` (no network, no child processes, read-only fs).
- Spec-first change (R11): the divergence contract was added to requirements.md, design.md and tasks.md *before* any code. The implementation (`core/exorcist/contract.ts`, `generators.ts`, `outcome.ts`) follows the design line by line. 26 tests incl. property tests for the checker; three hand-made mutations of `classify` (drop predicate, ignore pollution, ignore expected) each fail at least one test.
- Deploy: Vercel project `lazarus` (root dir `apps/web`, pnpm workspace) deployed at https://lazarus-iota.vercel.app. Smoke tests on five packages (dead `node-uuid`, healthy `zod`, scoped `@types/node`, nonexistent, CVE `lodash.set`) found two UI issues: "0 months ago" for fresh dates (fixed) and a package published 10 years ago with an unpatched HIGH CVE still gets a pulse (score 54 >= 50).
- Exorcist engine (Tasks 10-11): each side (original / revived) runs in its own `node --permission` worker (no network, no child processes, read-only fs) speaking tagged JSON over stdio (`codec.cjs` keeps undefined, NaN, -0, `__proto__` keys). The worker snapshots `Object.prototype`/`Array.prototype`/`Function.prototype` around each call, reports added keys as `pollution` and removes them. Steering `exorcist.md` (fileMatch) rules were implemented literally: outcomes include thrown errors and fixed seeds are recorded.
- Runner phases: (1) count exactly `numRuns` inputs with a never-failing property, (2) re-run with the same seed to shrink the first undeclared divergence, (3) shrink one declared divergence for the certificate's blocked-attack example. Integration tests use four tiny fixture packages (vulnerable, fixed, buggy outside class, over-blocking inside class) to prove the three counts and the verdict rules end to end. A first version of the "buggy" fixture was never triggered by random inputs (defect needed a rare path), which is a reminder that mutants for PBT must be reachable.
- Custom agents (Task 12): five Markdown agents in `.kiro/agents/` using the IDE 1.0 / CLI V3 format verified against kiro.dev docs (frontmatter + `tools` selectors + capability-based `permissions.rules`; the older `toolsSettings`/`allowedTools` are ignored by V3). Deny-overrides semantics are used for scoping: e.g. Medium has `fs_write` deny on `**` excluding `**/.kiro/**`; Undertaker's `git push`/`gh repo fork` are `ask` plus a PreToolUse hook (`scripts/require-approval.mjs`) that exits 2 unless the run log has an equivalent verdict, zero undeclared divergences and a human approval. `npm publish` is denied outright. The guard is covered by 6 tests.
- Hooks: `.kiro/hooks/lazarus.json` uses the v1 schema (`PostFileSave` + regex matcher) to run exorcist tests when files under `packages/core/src/exorcist/` change. Manual `userTriggered` hooks no longer exist in v1, so `/resurrect` will be a manually-included steering file (slash command).
- `pnpm lazarus <cmd>` is the shared CLI the agents call (autopsy, event, set-version, exorcise, approve, show), so every bot step lands in the same validated run log.
- Exorcist harness for object-path (`packages/core/targets/object-path.config.ts`): 19 targets (9 functions x default and inherited mode, plus the bound proxy), structure-aware generators. The first version of the generators let 2 of 7 injected bugs survive (`empty` string reset and `coalesce` null handling) because random paths almost never landed on a non-empty string or a `null`. Fixing the generators to derive paths from the generated object raised the mutation score to 7/7 (`targets/object-path.mutants.ts`). The Exorcist's own quality is therefore measured, not assumed.
- Honest limitation: `kiro-cli` is not installed on this machine (only the Kiro IDE), so the Medium and Surgeon steps of the object-path run were executed in the Kiro IDE chat session following the custom agents' prompts and permission scopes. Run events carry `via: "ide-chat"` to say so. Running the same crew headlessly (`kiro-cli --agent <name>`) is a user-side step.
- Certificate (Task 15, partial): `buildCertificate` is pure and throws unless the verdict is `equivalent` with zero undeclared divergences (property-tested against every verdict/undeclared combination). `pnpm lazarus certify` writes `runs/<pkg>/<id>.certificate.json`; the page `/cert/<pkg>/<id>` shows the three counts, before/after, toolchain audit, and a static "npm publish: available after maintainer/owner approval" line. The Approve dialog requires typing the package name and the hosted `/api/approve` is demo-only (no side effects).
- See the highlighted story below for the contract-checker flaw found in rehearsal.
- Certificate integrity for contracts: a contract run cannot be certified unless (a) at least one attack was blocked, (b) the certificate carries a "patch is ours, not an upstream release" statement citing the same advisory id.

---

## ⭐ Story: the checker that would have certified a vulnerable build

**Feature:** property-based testing (fast-check) and spec-driven design, used on LAZARUS's own proof machinery.

### What we built
LAZARUS lets a security fix change behavior on attack inputs and nowhere else (the *divergence contract*, R11). A pure function, `classify`, labels every generated input `equivalent`, `declared` (the fix changed it, as promised) or `undeclared`. The Exorcist only issues a certificate when `undeclared` is zero.

### What went wrong
The first `classify` said: *"if the original's outcome equals the revived outcome, the input is equivalent."* That sounds obviously right for a differential tester. It is wrong for a security fix: **an unpatched build equals the original exactly.** Run against an untouched copy of `lodash.set` (CVE-2020-8203, prototype pollution), the Exorcist reported `equivalent` with 0 divergences. A half-fix that only blocked `__proto__` (but not `constructor.prototype`) was also certified. The certificate would have been green on a build that still pollutes `Object.prototype`.

### What caught it, and what did not
- **Not caught:** the 26 tests I had written for `classify`, including property tests. They passed, because I wrote the property from the same wrong assumption ("equal outcomes are never divergences"). A unit test or a property test only checks the spec the author has in their head, and the spec in my head had a hole.
- **Caught:** the *rehearsal*, before the real lodash.set run. I ran the full differential pipeline (generated attack paths in dotted, bracket, quoted and array form, real sandboxed child processes, prototype-pollution snapshots) against throwaway copies of lodash.set: a correct fix, an untouched copy, and a `__proto__`-only fix. **Both wrong builds came back `equivalent`.** (An over-blocking variant was added afterwards, once the rule was fixed.) Property-based generation is what made the failure unmissable: hundreds of generated attack inputs per run, all polluting `Object.prototype` on both sides, all labelled equivalent. No hand-written example would have included the constructor path or the "both sides vulnerable" case.
- **Why unit tests would not have found it:** every hand-picked example I would have written (a path with `__proto__`, one benign path) behaves correctly under the buggy rule when the original pollutes and the revived does not. The flaw only appears when the revived build is wrong *in the same way as the original*, a case nobody writes by hand because it feels like "no change, so no problem".

### The fix
The contract's expected outcome is now required for **every** in-class input (R11.3 said so all along; the code did not): the revived side must match the expected behavior and leave `Object.prototype`, `Array.prototype`, `Function.prototype` and the `Object`/`Array`/`Function` constructors clean. Equality with the original no longer matters inside the class.

### Proof it stays fixed
- The property "a revived build that is vulnerable exactly like the original is `undeclared`, never `equivalent`" is now in `contract.test.ts`, plus properties for missing expected outcome, still-polluting revived, and partial fixes.
- Mutation check of the checker itself: three deliberate bugs injected into `classify` (ignore pollution, skip the expected check on equality, treat a missing expected as out-of-class). The first version of the test suite let one survive; strengthening one property killed it.
- Integration tests with fixture packages (`vulnerable-set`, `partial-fix-set`, `overblocking-set`, `fixed-set`) assert the verdicts end to end: untouched = diverged, partial fix = diverged, over-blocking = diverged, full fix = equivalent with declared divergences and 0 undeclared.
- Rehearsal numbers on a throwaway lodash.set copy (600 inputs per run): full fix 101 declared / 0 undeclared; untouched 101 undeclared; `__proto__`-only fix 70 undeclared; throw-on-`__proto__` fix 39 undeclared.

### Takeaway versus vibe coding
Vibe-coded, this would have shipped as a green badge. The spec (R11.3) described the right behavior; the code drifted from it; only an adversarial end-to-end rehearsal, powered by generated inputs, exposed the gap. The same loop (write the spec, write generators that attack it, run deliberately wrong implementations through the pipeline) is now how every target is validated before the real run.

---
