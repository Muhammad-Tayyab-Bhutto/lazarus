// Exorcist harness for object-path 0.11.8 (original) vs the Surgeon's revived working copy.
// No divergence contract: 0.11.8 has no open advisory, so every divergence must be undeclared == 0.
import fc from 'fast-check';
import { resolve } from 'node:path';
import type { ExorciseOptions, FunctionSpec } from '../src/exorcist';

const ROOT = resolve(import.meta.dirname, '../../..');
const original = resolve(ROOT, '.lazarus/work/object-path/original/package');
const revived = resolve(ROOT, '.lazarus/work/object-path/revived');

// A small shared alphabet so paths actually hit keys that exist. Includes quirk-triggering keys:
// "01" (stays a string), "NaN" (getKey turns it into NaN), "-0", and the magic property names.
const KEYS = ['a', 'b', 'c', '0', '1', '2', '01', 'NaN', '-0', '__proto__', 'prototype', 'constructor', 'toString', 'length'];
const key = fc.constantFrom(...KEYS);

const leaf = fc.oneof(
  fc.integer({ min: -3, max: 3 }), fc.string({ maxLength: 3 }), fc.boolean(), fc.constant(null), fc.constant(undefined),
  fc.constant(NaN), fc.constant(0), fc.constant(''), fc.double({ noDefaultInfinity: true, noNaN: true }),
);

type Tree = unknown;
const tree: fc.Arbitrary<Tree> = fc.letrec<{ node: Tree; own: Tree; inherited: Tree; sparse: Tree }>((tie) => ({
  node: fc.oneof({ depthSize: 'small', withCrossShrink: true },
    { weight: 3, arbitrary: leaf },
    { weight: 3, arbitrary: fc.array(tie('node'), { maxLength: 3 }) },
    { weight: 4, arbitrary: tie('own') },
    { weight: 1, arbitrary: tie('inherited') },
    { weight: 1, arbitrary: tie('sparse') },
    { weight: 1, arbitrary: fc.constant(Object.create(null)) }),
  own: fc.dictionary(fc.constantFrom('a', 'b', 'c', '0', '1', '01', 'length', 'toString'), tie('node'), { maxKeys: 3 }),
  // own properties plus an inherited layer: distinguishes default mode (own only) from inherited mode
  inherited: fc.tuple(fc.dictionary(fc.constantFrom('a', 'b', '0'), tie('node'), { maxKeys: 2 }), fc.dictionary(fc.constantFrom('a', 'b', 'c', '1'), tie('node'), { maxKeys: 2 })).map(([own, proto]) => {
    const o = Object.create(proto) as Record<string, unknown>;
    for (const [k, v] of Object.entries(own)) Object.defineProperty(o, k, { value: v, enumerable: true, writable: true, configurable: true });
    return o;
  }),
  sparse: fc.tuple(fc.integer({ min: 1, max: 4 }), fc.array(tie('node'), { maxLength: 2 })).map(([len, items]) => {
    const a = new Array(len); items.forEach((v, i) => { a[i * 2 % len] = v; }); return a;
  }),
})).node;

const obj = fc.oneof({ weight: 8, arbitrary: tree }, { weight: 1, arbitrary: fc.constantFrom(null, undefined, 0, 'str', 42, true) });

// Paths in every form object-path accepts, plus odd values it should shrug off.
const pathKey = fc.oneof({ weight: 3, arbitrary: key }, { weight: 1, arbitrary: fc.integer({ min: -1, max: 3 }) });
const path = fc.oneof(
  { weight: 4, arbitrary: fc.array(key, { minLength: 1, maxLength: 4 }).map((k) => k.join('.')) },
  { weight: 4, arbitrary: fc.array(pathKey, { minLength: 1, maxLength: 4 }) },
  { weight: 1, arbitrary: fc.integer({ min: -2, max: 3 }) },
  { weight: 1, arbitrary: fc.constantFrom('', [], undefined, null, 0, NaN, true, false, {}, 3.5, 'a..b', '.a', 'a.', [undefined], [null], [[]], [{}]) },
);

const value = fc.oneof(leaf, fc.array(leaf, { maxLength: 2 }), fc.dictionary(fc.constantFrom('a', 'b'), leaf, { maxKeys: 2 }));
const at = fc.oneof(fc.integer({ min: -3, max: 5 }), fc.constantFrom(undefined, NaN, '1', 1.7, null, 'x'));

// Structure-aware paths: random paths rarely land on a non-empty string or a null, so most behaviors of
// `empty`, `coalesce`, `del` and `insert` would never run. Derive paths that exist inside the generated object.
function existingPaths(o: unknown, prefix: string[] = [], out: string[][] = [], depth = 0): string[][] {
  if (o === null || typeof o !== 'object' || depth > 3) return out;
  for (const k of Object.keys(o)) {
    out.push([...prefix, k]);
    existingPaths((o as Record<string, unknown>)[k], [...prefix, k], out, depth + 1);
  }
  return out.slice(0, 40);
}
const asPath = (segs: string[]) => fc.oneof(
  fc.constant(segs.join('.')),
  fc.constant(segs.map((k) => (/^(0|[1-9]\d*)$/.test(k) ? Number(k) : k))),
  fc.constant(segs),
);
const pathFor = (o: unknown): fc.Arbitrary<unknown> => {
  const known = existingPaths(o);
  return known.length === 0 ? path : fc.oneof({ weight: 3, arbitrary: fc.constantFrom(...known).chain(asPath) }, { weight: 2, arbitrary: path });
};
const objAndPath = obj.chain((o) => fc.tuple(fc.constant(o), pathFor(o)));
const tail = <T extends unknown[]>(...rest: { [K in keyof T]: fc.Arbitrary<T[K]> }) => fc.tuple(...rest);

const shapes: Record<string, fc.Arbitrary<unknown[]>> = {
  get: objAndPath.chain(([o, p]) => tail(fc.constant(o), fc.constant(p), fc.oneof(fc.constant(undefined), leaf))),
  has: objAndPath,
  set: objAndPath.chain(([o, p]) => tail(fc.constant(o), fc.constant(p), value, fc.constantFrom(undefined, true, false, 0, 1))),
  ensureExists: objAndPath.chain(([o, p]) => tail(fc.constant(o), fc.constant(p), value)),
  insert: objAndPath.chain(([o, p]) => tail(fc.constant(o), fc.constant(p), value, at)),
  push: objAndPath.chain(([o, p]) => fc.tuple(fc.constant(o), fc.constant(p), value, fc.array(value, { maxLength: 2 })).map(([a, b, c, more]) => [a, b, c, ...more])),
  empty: objAndPath,
  del: objAndPath,
  coalesce: obj.chain((o) => tail(fc.constant(o), fc.array(pathFor(o), { maxLength: 3 }), fc.oneof(fc.constant(undefined), leaf))),
};

const names = Object.keys(shapes);
const functions: FunctionSpec[] = [
  // `default(obj)` returns the bound proxy; compares which methods exist and their names
  { name: 'default', args: fc.tuple(obj) as fc.Arbitrary<unknown[]> },
  ...names.map((n) => ({ name: n, args: shapes[n]! })),
  ...names.map((n) => ({ name: `withInheritedProps.${n}`, args: shapes[n]! })),
];

const config: Omit<ExorciseOptions, 'numRuns'> & { numRuns: number } = {
  original: { entry: original, readRoot: original },
  revived: { entry: revived, readRoot: revived },
  functions,
  seed: 20261129,
  numRuns: 5000,
};
export default config;
