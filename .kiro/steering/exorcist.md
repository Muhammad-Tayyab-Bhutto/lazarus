---
inclusion: fileMatch
fileMatchPattern: 'packages/core/src/exorcist/**'
---
# Exorcist harness rules
- Differential testing only: for each exported function f, assert deepEqual(original(x), revived(x)).
- Compare outcomes, not just values: returned value, thrown error (name + message), and Promise rejection.
- Arbitraries are derived from JSDoc/TS signatures where possible, else from a generic `fc.anything()` fallback.
- Always set a fixed seed in recorded runs and store `seed`, `numRuns`, and the shrunk counterexample.
- Load original from an npm-installed pinned version in an isolated dir; never import both into one module graph.
- Exorcist is read-only on source. Skip (and report) functions that are non-deterministic or perform I/O.
