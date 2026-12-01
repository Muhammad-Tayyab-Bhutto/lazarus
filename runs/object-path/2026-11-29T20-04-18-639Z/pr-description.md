Hi Mario, and thank you for object-path. It is a small library that a lot of projects quietly depend on, and I wanted to offer a way to keep it easy to maintain. This is a draft; please treat it as a proposal, and feel free to close it or ask me to split it up.

## What changed

- `src/index.ts` is a line-by-line TypeScript port of `index.js`. Same function names, same order, same quirks.
- The package now ships first-party types and a dual build: `dist/index.cjs`, `dist/index.mjs`, and `dist/object-path.umd.js` (CommonJS, AMD and the `objectPath` browser global, as before), plus an `exports` map.
- `index.js` stays as a one-line shim, so `require('object-path/index.js')` keeps working.
- Tooling: Node's built-in test runner replaces mocha/nyc/coveralls (the existing `test.js` is untouched and runs through a tiny globals shim), and a GitHub Actions workflow on Node 20, 22 and 24 replaces the Travis config, whose service has shut down.
- `README` badges and a changelog entry. I proposed `0.12.0`, but the version is of course your call.

## What did not change

Behavior. No new runtime dependencies. No new public functions. The license is untouched.

## Evidence

- **95,000 generated inputs, 0 divergences** from 0.11.8. Every exported function (`get`, `set`, `has`, `del`, `push`, `insert`, `empty`, `ensureExists`, `coalesce`, and the bound proxy) was compared against the published 0.11.8 in both default and inherited-props mode, using differential property-based testing with fast-check. The comparison covers return values, thrown errors, and mutation of the arguments, and it deliberately includes quirky inputs (`"01"`, `"NaN"`, `__proto__`, `constructor`, sparse arrays, objects with inherited properties, null-prototype objects).
- **All 90 existing upstream tests pass, unchanged.**
- **`npm audit`: 32 advisories (6 critical) in the dev-dependency tree before, 0 after.** (`object-path` itself had no open advisory.)
- To check that the harness can actually fail, I injected 7 deliberate bugs into a copy of the build; it caught all 7.
- CI on my fork is green on Node 20, 22 and 24 for exactly this commit: https://github.com/Muhammad-Tayyab-Bhutto/object-path/actions/runs/46655562465
- Types were checked under `nodenext` and `node10` module resolution.

The full certificate (counts, seed, before/after) is here: https://lazarus-iota.vercel.app/cert/object-path/2026-11-29T20-04-18-639Z
The behavior spec I reverse-engineered from your code and tests, which the proof checks against, is here: https://github.com/Muhammad-Tayyab-Bhutto/lazarus/tree/main/runs/object-path/2026-11-29T20-04-18-639Z/specs

## Things you should know

- `dist/` is not committed; it is built by `npm run build` (run automatically on `prepare`, so installing from git also builds it). Bower and `component` installs straight from git would therefore need a build step. I did not touch `bower.json` or `component.json`.
- I added a `files` allow-list, so the npm tarball no longer includes `test.js`, `benchmark.js`, `bower.json` or `component.json`.
- The code is built for ES2018 and `engines` is unchanged, but CI only runs Node 20, 22 and 24. I have not tested Node 10 to 18.
- I could not publish anything, and nothing here does. Releasing is entirely yours.

## How this was made

This change was produced with [LAZARUS](https://lazarus-iota.vercel.app), an open-source "resurrection crew" built for the Kiroween 2026 hackathon (Resurrection category), using Kiro. The tool reverse-engineers a spec from a dormant library, performs the upgrade, and only offers it after the revived code has been proven equivalent to the original; a human reviewed it and decided to submit it. If you would rather not receive AI-assisted pull requests, I understand and will not take it personally.
