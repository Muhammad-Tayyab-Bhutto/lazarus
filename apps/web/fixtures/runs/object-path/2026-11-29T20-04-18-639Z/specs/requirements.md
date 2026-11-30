# Requirements: object-path 0.11.8 (revived)

Source of truth: `index.js`, `test.js` (90 tests), README. Every requirement below is observable through the public API and will be checked by differential testing against the published 0.11.8.

Glossary: **path** = dotted string, number, or array of string/number keys. **default mode** = `objectPath` and `create()`. **inherited mode** = `withInheritedProps` and `create({includeInheritedProps:true})`.

## R1. Module surface
1. THE package SHALL export a function-object `objectPath(obj)` with methods `has, ensureExists, set, insert, empty, push, coalesce, get, del`, plus `create(options)` and `withInheritedProps`.
2. WHEN called as `objectPath(obj)`, THE package SHALL return a proxy with every method bound to `obj`, excluding `create`.
3. THE package SHALL load as CommonJS (`require`), ES module (`import`), AMD, and as the browser global `objectPath`.

## R2. Path handling
1. WHEN `path` is a number, THE package SHALL treat it as `[path]`.
2. WHEN `path` is a string, THE package SHALL split it on `.` (a string without dots is one key).
3. WHEN a key is a string equal to `String(parseInt(key))` (e.g. `"0"`, `"12"`, not `"01"`), THE package SHALL treat it as the integer key.
4. THE package SHALL accept unicode keys and keys containing dots when given as array elements.

## R3. get(obj, path, default)
1. IF `path` is empty (`""`, `[]`, `undefined`, `null`, `0` is NOT empty), THEN `get` SHALL return `obj`.
2. IF `obj` is `null` or `undefined`, THEN `get` SHALL return `default`.
3. IF any segment is missing, THEN `get` SHALL return `default` (`undefined` if omitted).
4. IN default mode `get` SHALL read own properties only (array indices count as own for number keys).
5. IN inherited mode `get` SHALL read inherited properties and SHALL throw `Error("For security reasons, object's magic properties cannot be set")` for `__proto__`, `prototype`, and `constructor` when the value is a function.

## R4. set(obj, path, value, doNotReplace)
1. `set` SHALL return the previous value at the final key (`undefined` if there was none), and SHALL return `obj` when `path` is empty.
2. WHEN an intermediate segment is `undefined`, `set` SHALL create `[]` if the next key is a number, otherwise `{}`.
3. WHEN `doNotReplace` is truthy and a value exists at the final key, `set` SHALL leave it unchanged.
4. IN default mode `set` SHALL NOT write through inherited properties (including `__proto__`); the object's own property is created instead.
5. IN inherited mode `set` SHALL throw the magic-property error from R3.5.

## R5. Other mutators
1. `ensureExists(obj, path, value)` SHALL equal `set(obj, path, value, true)`.
2. `push(obj, path, ...values)` and `insert(obj, path, value, at)` SHALL create an array at `path` when the current value is not an array; `insert` SHALL coerce `at` with `~~at`.
3. `empty(obj, path)` SHALL: return `undefined` for empty path, `null` obj or falsy current value; reset strings to `""`, booleans to `false`, numbers to `0`; truncate arrays in place; delete own properties of plain objects (inherited mode: all `hasShallowProperty`); set any other type to `null`.
4. `del(obj, path)` SHALL return `obj`; remove array items with `splice`; `delete` object keys; do nothing for missing or inherited keys in default mode.
5. `coalesce(obj, paths, default)` SHALL return the first value that is not `undefined`, including falsy values.

## R6. has(obj, path)
1. `has` SHALL return `!!obj` for an empty path.
2. IN default mode `has` SHALL be true only for own properties (arrays: number keys below `length`); IN inherited mode it SHALL use the `in` operator.
3. `has` SHALL distinguish a missing key from a key whose value is `undefined`.

## R7. Revival goals (non-functional)
1. THE build SHALL pass on Node 20, 22 and 24 in GitHub Actions.
2. `npm audit` of the dev dependency tree SHALL report zero advisories after revival (baseline: 32, 6 critical).
3. THE package SHALL ship first-party TypeScript types, an `exports` map, and keep `require('object-path/index.js')` working.
4. THE existing 90 upstream tests SHALL pass unchanged against the built CommonJS output.
5. THE revived package SHALL be behaviorally equivalent to 0.11.8 for every exported function, in both modes, as proven by the Exorcist (zero undeclared divergences). No divergence contract is declared: object-path 0.11.8 has no open advisory.
