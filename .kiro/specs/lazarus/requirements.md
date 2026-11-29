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
2. WHEN score < 50, THE heartbeat SHALL render as a flatline (decided in Task 7: real dead packages score 20 to 45); WHEN a pulse state is set (post-exorcism), THE heartbeat SHALL animate a pulse.
3. WHERE `prefers-reduced-motion` is set, THE heartbeat SHALL be static.
4. IF a field is `unavailable`, THE Slab SHALL display "unknown" with the reason instead of failing.

## R4. Resurrection crew (local)
**Story:** As a maintainer, I run the full crew locally via Kiro CLI/Crew.
1. THE Medium SHALL write `requirements.md`, `design.md`, `tasks.md` and steering docs only under `.kiro/` of the target working copy.
2. THE Surgeon SHALL write only inside an isolated working copy and SHALL NOT have publish or push permissions.
3. THE Exorcist SHALL be read-only on source and SHALL write only results to the run log.
4. THE Undertaker SHALL NOT push, publish or open a PR until a human approval is recorded in the run log.
5. EACH bot step SHALL append a timestamped event to the run log: bot, action, status, artifacts (paths), and summary.
6. THE crew SHALL be defined as custom agents in `.kiro/agents/`, one per bot.

## R5. Exorcism (differential property testing)
1. FOR each exported function of the Target, THE Exorcist SHALL run fast-check asserting original and revived return equal values (deep equality) or throw errors of equal name and message.
2. WHEN a divergence is found, THE Exorcist SHALL record the shrunk counterexample, seed, and both outputs.
3. THE Exorcist SHALL record per function: `numRuns`, `divergences`, `status` (`pass | fail | skipped`), and a skip reason for non-deterministic or I/O functions.
4. THE Exorcist SHALL use a fixed seed in recorded runs so results are reproducible.
5. THE overall verdict SHALL be `equivalent` only if there are zero divergences and at least one function was tested.
6. IF the Target has no testable exports, THEN THE Exorcist SHALL return verdict `inconclusive`, never `equivalent`.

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
5. WHEN approval is recorded locally, THE Undertaker MAY push a branch and open a draft PR; it SHALL NOT merge or `npm publish`.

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
