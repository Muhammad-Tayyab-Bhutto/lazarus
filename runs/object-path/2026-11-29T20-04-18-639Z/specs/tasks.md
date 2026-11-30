# Tasks: object-path revival (for the Surgeon)

- [ ] 1. Baseline: run upstream `npm test` on the untouched clone and record the result (90 passing) and `npm audit` counts.
- [ ] 2. Port `index.js` to `src/index.ts` line by line, typed loosely (`any` for user objects). Do not "improve" logic.
- [ ] 3. Add `src/cjs.ts` and a build script using esbuild producing `dist/index.cjs`, `dist/index.mjs`, `dist/object-path.umd.js`; generate `.d.ts` / `.d.cts`.
- [ ] 4. Replace `index.js` with a shim to `dist/index.cjs`; add the `exports` map; keep `main`.
- [ ] 5. Point `test.js` at the built CJS output (one-line change) and keep all 90 tests unchanged.
- [ ] 6. Tooling: mocha to current, nyc to c8, remove coveralls and `.travis.yml`, add `.github/workflows/ci.yml` (Node 20/22/24), refresh README badges.
- [ ] 7. `npm audit` must be clean; record before/after.
- [ ] 8. Bump version to 0.12.0 (proposed; maintainer decides) and call `pnpm lazarus set-version`.
- [ ] 9. Hand the working copy to the Exorcist.
