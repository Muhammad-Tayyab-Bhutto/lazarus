# Requirements: LAZARUS MVP

Glossary: **Target** = the dead npm package/GitHub repo. **Original** = the pinned published version. **Revived** = the Surgeon's build. **Run log** = JSON file in `runs/<pkg>/<timestamp>.json`.

## R1. Intake
**Story:** As a developer, I paste a GitHub URL or npm package name and get an autopsy.
1. WHEN the user submits a string, THE System SHALL normalize it to `{npmName?, owner?, repo?}` accepting `name`, `@scope/name`, `github.com/o/r`, `https://github.com/o/r(.git)`, and `npmjs.com/package/name`.
2. IF the input cannot be parsed, THEN THE System SHALL show an inline error and make no API calls.
3. IF the input resolves to a non-existent or private repo/package, THEN THE System SHALL show a "no body found" message naming the cause (404 / private).
4. WHEN the input is valid, THE System SHALL navigate to `/slab/<pkg>` and stream autopsy progress.

## R2. Coroner autopsy
**Story:** As a developer, I want a cause-of-death report and vital-signs score.
1. THE Coroner SHALL collect: last commit date, last npm publish date, deprecated flag, archived flag, dependency staleness (declared vs latest), open CVEs from osv.dev, CI status of the default branch, weekly downloads.
2. THE Coroner SHALL compute a vital-signs score in 0–100 as a deterministic function of the collected data.
3. WHEN a data source fails or times out (8 s), THE Coroner SHALL mark that field `unavailable` with a reason and still return a report.
4. WHILE GitHub rate-limited (403/429), THE System SHALL use `GITHUB_TOKEN` if set, else serve cached data, else report `unavailable` with reset time.
5. THE Coroner SHALL be read-only: it SHALL NOT write to any repo or the filesystem except the response cache.
6. THE System SHALL cache API responses (TTL 1 h) and SHALL return identical reports for identical inputs within TTL.
7. THE report SHALL include a cause of death from the set `abandoned | deprecated | vulnerable | build-broken | stale-deps | alive`, with the evidence behind it.

## R3. Slab view
1. THE Slab page SHALL show the heartbeat line, score, cause of death, CVE list (id, severity, fixed-in), dependency table, and downloads.
2. THE heartbeat SHALL render as a flatline WHEN score < 50 (decided in Task 7: real dead packages score 20 to 45) OR WHEN osv.dev reports any HIGH or CRITICAL advisory for the latest version (unpatched by definition), whatever the score; otherwise it SHALL animate a pulse. A package with such an advisory SHALL NOT be reported as `alive`.
3. WHERE `prefers-reduced-motion` is set, THE heartbeat SHALL be static.
4. IF a field is `unavailable`, THE Slab SHALL display "unknown" with the reason instead of failing.

## R4. Resurrection crew (local)
**Story:** As a maintainer, I run the full crew locally via Kiro CLI/Crew.
1. THE Medium SHALL write `requirements.md`, `design.md`, `tasks.md` and steering docs only under `.kiro/` of the target working copy.
2. THE Surgeon SHALL write only inside an isolated working copy and SHALL NOT have publish or push permissions.
3. THE Exorcist SHALL be read-only on source and SHALL write only results to the run log.
4. THE Undertaker SHALL NOT fork, push or open a PR until a human approval is recorded in the run log.
5. EACH bot step SHALL append a timestamped event to the run log: bot, action, status, artifacts (paths), summary, and `via` (`crew` for a Kiro Crew bot, `kiro-agent`, `ide-chat`, or `tool`).
6. THE crew SHALL be defined as custom agents in `.kiro/agents/`, one per bot.
7. UPON approval, THE Undertaker SHALL create a GitHub fork under the approving user's account and push the revived branch there.
8. IF the upstream repository exists and is not archived and the Target has its own upstream repo, THEN THE Undertaker SHALL open a draft PR upstream; otherwise it SHALL stop at the fork and record the reason in the run log.
9. THE Undertaker SHALL NOT run `npm publish` or any registry write, in any mode.

## R5. Exorcism (differential property testing)
1. FOR each exported function of the Target, THE Exorcist SHALL run fast-check asserting original and revived return equal values (deep equality) or throw errors of equal name and message.
2. WHEN a divergence is found, THE Exorcist SHALL record the shrunk counterexample, seed, and both outputs.
3. THE Exorcist SHALL record per function: `numRuns`, `divergences`, `status` (`pass | fail | skipped`), and a skip reason for non-deterministic or I/O functions.
4. THE Exorcist SHALL use a fixed seed in recorded runs so results are reproducible.
5. THE overall verdict SHALL be `equivalent` only if there are zero undeclared divergences (see R11) and at least one function was tested.
6. IF the Target has no testable exports, THEN THE Exorcist SHALL return verdict `inconclusive`, never `equivalent`.
7. THE Exorcist SHALL record, per side, any `Object.prototype` pollution caused by a call, and SHALL restore the prototype after every call so one input cannot corrupt later inputs.

## R6. Resurrection timeline & exorcism panel
1. THE `/run/<pkg>/<id>` page SHALL replay a run log as an ordered timeline with bot, action, status, and links to diffs, specs and test results.
2. THE Exorcism panel SHALL show per-function run counts, total inputs, divergences, counterexamples, and animate the pulse as functions turn green.
3. THE replay SHALL work without any network access beyond the app itself.
4. IF a run log fails schema validation, THEN THE page SHALL show which field is invalid and not crash.

## R7. Resurrection Certificate
1. THE Certificate SHALL include: package/version before and after, CVEs closed (ids), dependencies updated, build status before/after, exorcism summary, seed, run-log reference, PR/fork link.
2. THE Certificate SHALL be generated only when the exorcism verdict is `equivalent`.
3. THE "Approve & ship" button SHALL open a confirmation dialog stating exactly what will be pushed, and SHALL require typing the package name to confirm.
4. IN the hosted app, THE button SHALL record approval in demo mode only and SHALL NOT call GitHub write APIs.
5. WHEN approval is recorded locally, THE Undertaker SHALL act per R4.7 to R4.9 (fork, draft PR where applicable); it SHALL NOT merge or `npm publish`.
6. THE Certificate SHALL show prominently the three counts `equivalentInputs`, `declaredDivergences` and `undeclaredDivergences` (always 0), and, when a contract exists, the contract (CVE ID, predicate, expected behavior) and one shrunk example of the blocked attack with original and revived outcomes.
7. THE Certificate SHALL show the npm publish step as "available after maintainer/owner approval" and SHALL NOT offer any control that publishes.
8. WHEN a divergence contract exists, THE Certificate SHALL state prominently that the patch was authored by LAZARUS and is not an upstream release, and SHALL cite the contract's advisory id; certificate generation SHALL fail without that statement.

## R8. Real resurrections
1. THE project SHALL include at least 2 recorded resurrections with real PR or fork links, each with a valid run log and certificate.

## R9. Non-functional
1. THE web app SHALL meet WCAG AA contrast, visible focus states, keyboard navigation.
2. THE autopsy SHALL complete or degrade within 15 s for packages up to 500 dependencies' metadata scope (direct deps only).
3. No secrets SHALL appear in code, logs or run logs.
4. THE repo SHALL contain MIT LICENSE, `.kiro/` (not ignored), README with local-crew setup, THIRD_PARTY.md, KIRO_USAGE.md.
5. THE hosted URL SHALL be public and reachable.

## R10. Kiro integration
1. THE repo SHALL include specs, steering (incl. a fileMatch doc), 4 hooks (exorcist-save test run, run-log fixture regen, manual `/resurrect`, docs sync), 5 custom agents, GitHub MCP config and/or custom MCP server (`autopsy`, `exorcise`, `certify`), and a `lazarus` Power with POWER.md.
2. KIRO_USAGE.md SHALL document each feature: what, why, difference from vibe coding.

## R11. Intentional divergence contract
**Story:** As a maintainer, I want a security fix to be allowed to change behavior on attack inputs, and nowhere else.
1. A resurrection MAY declare one divergence contract: `{ id (e.g. a CVE ID), description, predicate, expected }`. THE contract SHALL be serializable JSON and SHALL be stored in the run log and certificate.
2. THE `predicate` SHALL be a pure function of the call arguments (declared as data, e.g. "path argument contains any of `__proto__`, `constructor`, `prototype`"); path arguments SHALL be recognized in dotted-string, bracket-string and array forms.
3. THE `expected` behavior SHALL define the required revived outcome for every input inside the class, and SHALL include the invariant that `Object.prototype` is not modified by the revived side.
4. FOR every input, THE contract checker SHALL classify the result as exactly one of: `equivalent`, `declared`, or `undeclared`. Outside the class, `equivalent` means original and revived outcomes are equal; anything else is `undeclared`. Inside the class the `expected` outcome is required of the revived side and the revived side must not pollute any shared prototype: `equivalent` if original, revived and expected agree; `declared` if the original differs but the revived matches `expected`; `undeclared` otherwise. In particular a revived build that is still vulnerable exactly like the original is `undeclared`, never `equivalent`.
5. THE Exorcist SHALL report `equivalentInputs`, `declaredDivergences`, `undeclaredDivergences`, and their sum SHALL equal the number of inputs run.
6. THE verdict SHALL be `diverged` if `undeclaredDivergences > 0`; `inconclusive` if a contract is declared but `declaredDivergences + in-class equivalent inputs` is 0 (the class was never exercised); otherwise `equivalent`.
7. WHEN a contract is declared, THE input generators SHALL deliberately produce in-class inputs (at least 25% of runs for the affected function), including all three path forms and unsafe segments at every position.
8. THE Exorcist SHALL keep one shrunk example of a `declared` divergence (the blocked attack) with both outcomes and the pollution observed on the original side.
9. IF no contract is declared, THEN every divergence SHALL be `undeclared`.
10. THE contract checker SHALL be a pure module covered by property tests (classification is total and exclusive, equal outcomes are never divergences, predicate recognizes every path form, counts sum to total).
