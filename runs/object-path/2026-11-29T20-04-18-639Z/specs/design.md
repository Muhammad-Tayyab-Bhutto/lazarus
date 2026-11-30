# Design: object-path revival

## Current structure (0.11.8)
- Single UMD file `index.js` (320 lines): helpers (`isEmpty`, `isObject`, `isArray`, `getKey`), `factory(options)` returning `objectPath`, and `mod = factory()` with `mod.create` and `mod.withInheritedProps`.
- `hasShallowProperty` / `getShallowPropertySafely` are chosen once per instance from `options.includeInheritedProps`.

## Target structure
```
src/index.ts          # faithful TypeScript port of factory(); default export is the instance
src/cjs.ts            # `export = mod` entry so require() returns the function itself
dist/index.cjs        # esbuild, format=cjs
dist/index.mjs        # esbuild, format=esm
dist/object-path.umd.js  # esbuild iife, global `objectPath` (browser/AMD users)
dist/index.d.ts, index.d.cts
index.js              # shim: module.exports = require('./dist/index.cjs')
```

## Quirks that MUST be preserved (the Exorcist checks all of these)
1. `getKey` uses `parseInt(key).toString() === key`: `"01"` and `"1e3"` stay strings, `"-0"` stays a string, `"9007199254740993"` stays a string (precision loss).
2. `set` returns the *previous* value, not the object.
3. Numeric paths are wrapped before the emptiness check, so `get(obj, 0)` reads key `0` and `get(obj, NaN)` reads key `NaN`; neither is "empty".
4. `insert` and `push` mutate and return `undefined`.
5. `has` on arrays uses `j < obj.length` only for number keys; string keys on arrays use `hasOwnProperty`.
6. `empty` returns the *old* value only through `set` (primitives); arrays and objects return `undefined`.
7. Error message text of the magic-property guard.
8. Proxy created by `objectPath(obj)` binds `Object.keys(objectPath)` at call time and skips `create`.

## Changes allowed
Tooling, packaging, types and tests only. No behavior change. No new public functions. No removal of the UMD global.

## Divergence contract
None. Rationale: 0.11.8 already contains the fixes for CVE-2020-15256 and CVE-2021-23434; osv.dev reports no open advisory for 0.11.8.

## Verification plan (Exorcist)
Functions: `get, set, has, del, push, insert, empty, ensureExists, coalesce` on `default`, plus the same calls through `withInheritedProps` and `create({includeInheritedProps:true})`. Generators draw keys from a small shared alphabet (`a b c 0 1 01 __proto__ constructor prototype`) so lookups hit, mix path forms (string, array, number), and include `undefined`, `null`, NaN, sparse arrays and falsy values. Outcomes compare return value, thrown error name and message, and the mutated arguments.
