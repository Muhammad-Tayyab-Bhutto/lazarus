import fc from 'fast-check';
import type { DivergenceContract } from '../schemas';

const SAFE_KEY = fc.stringMatching(/^[a-z][a-z0-9_]{0,6}$/);
const INDEX = fc.nat(5).map(String);

/** Benign path segments, never members of `exclude`. */
export const benignSegments = (exclude: readonly string[] = []) =>
  fc.oneof({ weight: 4, arbitrary: SAFE_KEY }, { weight: 1, arbitrary: INDEX }).filter((s) => !exclude.includes(s));

type Form = 'dotted' | 'bracket' | 'quoted' | 'array';

export function renderPath(segs: string[], form: Form): string | string[] {
  if (form === 'array') return segs;
  const isIndex = (s: string) => /^\d+$/.test(s);
  return segs
    .map((s, i) => {
      if (form === 'dotted') return i === 0 ? s : `.${s}`;
      if (form === 'bracket') return i === 0 && !isIndex(s) ? s : `[${s}]`;
      return i === 0 ? s : `["${s}"]`;
    })
    .join('');
}

/** Paths made only of benign segments, in every supported form. */
export const benignPath = (contract?: DivergenceContract) =>
  fc.tuple(fc.array(benignSegments(contract?.predicate.segments), { minLength: 1, maxLength: 4 }), fc.constantFrom<Form>('dotted', 'bracket', 'quoted', 'array'))
    .map(([segs, form]) => renderPath(segs, form));

/**
 * Attack paths: at least one segment from the contract at a random position (first, middle or last),
 * rendered in dotted, bracket, quoted-bracket and array form, mixed with benign segments.
 */
export const attackPath = (contract: DivergenceContract) =>
  fc.tuple(
    fc.array(benignSegments(contract.predicate.segments), { maxLength: 3 }),
    fc.constantFrom(...contract.predicate.segments),
    fc.array(benignSegments(contract.predicate.segments), { maxLength: 3 }),
    fc.constantFrom<Form>('dotted', 'bracket', 'quoted', 'array'),
  ).map(([pre, bad, post, form]) => renderPath([...pre, bad, ...post], form));

/**
 * Argument-tuple generator that mixes `base` with attack inputs so the declared class is deliberately exercised.
 * `build(path)` turns a generated path into a full args tuple. ~1/3 of runs are attacks (R11.7 requires >= 25%).
 */
export function withContract<A extends unknown[]>(
  contract: DivergenceContract,
  base: fc.Arbitrary<A>,
  build: (path: string | string[]) => fc.Arbitrary<A>,
): fc.Arbitrary<A> {
  return fc.oneof(
    { weight: 2, arbitrary: base },
    { weight: 1, arbitrary: attackPath(contract).chain(build) },
  );
}
