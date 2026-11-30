import type { Classification, DivergenceContract, Outcome } from '../schemas';
import { outcomeEquals } from './outcome';

/** Normalizes a lodash-style path argument to segments. Handles array, dotted and bracket forms. */
export function pathSegments(path: unknown): string[] {
  if (Array.isArray(path)) return path.map((p) => String(p));
  if (typeof path === 'number') return [String(path)];
  if (typeof path !== 'string') return [];
  const out: string[] = [];
  // a.b, a[b], a["b"], a['b'], a[0]
  const re = /[^.[\]]+|\[(?:(-?\d+(?:\.\d+)?)|(["'])((?:(?!\2)[^\\]|\\.)*?)\2)\]|(?=(?:\.|\[\])(?:\.|\[\]|$))/g;
  for (const m of path.matchAll(re)) {
    if (m[2] !== undefined) out.push(String(m[3] ?? '').replace(/\\(\\)?/g, '$1'));
    else if (m[1] !== undefined) out.push(m[1]);
    else out.push(m[0]);
  }
  return out;
}

/** True when the call's arguments are inside the declared divergence class. Pure. */
export function matchesPredicate(contract: DivergenceContract, args: unknown[]): boolean {
  const { arg, segments } = contract.predicate;
  const set = new Set(segments);
  return pathSegments(args[arg]).some((s) => set.has(s));
}

export interface Classified {
  class: Classification;
  /** Set only for `undeclared`: why this divergence is not allowed. */
  reason?: 'outsideClass' | 'violatesExpected';
}

/**
 * Total and exclusive classification of one input.
 *
 * Outside the declared class: `equivalent` if outcomes are equal, else `undeclared`.
 * Inside the declared class the contract's `expected` outcome is REQUIRED of the revived side, and the revived side
 * must not have polluted any shared prototype. Then: `equivalent` if original, revived and expected all agree;
 * `declared` if the original differs but the revived matches expected; `undeclared` (violatesExpected) otherwise.
 * That last case includes a revived build that is still vulnerable in exactly the way the original is.
 * Without a contract every divergence is `undeclared`.
 */
export function classify(
  contract: DivergenceContract | undefined,
  args: unknown[],
  original: Outcome,
  revived: Outcome,
  expected: Outcome | undefined,
): Classified {
  const inClass = !!contract && matchesPredicate(contract, args);
  if (!inClass) return outcomeEquals(original, revived) ? { class: 'equivalent' } : { class: 'undeclared', reason: 'outsideClass' };
  const clean = !revived.pollution || revived.pollution.length === 0;
  if (!expected || !clean || !outcomeEquals(revived, expected)) return { class: 'undeclared', reason: 'violatesExpected' };
  return outcomeEquals(original, revived) ? { class: 'equivalent' } : { class: 'declared' };
}

export interface Tally {
  total: number;
  equivalentInputs: number;
  declaredDivergences: number;
  undeclaredDivergences: number;
  outsideClass: number;
  violatesExpected: number;
  /** Inputs inside the class, whether or not they diverged. */
  inClassRuns: number;
}

export const emptyTally = (): Tally => ({
  total: 0, equivalentInputs: 0, declaredDivergences: 0, undeclaredDivergences: 0, outsideClass: 0, violatesExpected: 0, inClassRuns: 0,
});

export function addToTally(t: Tally, c: Classified, inClass: boolean): Tally {
  const n = { ...t, total: t.total + 1, inClassRuns: t.inClassRuns + (inClass ? 1 : 0) };
  if (c.class === 'equivalent') n.equivalentInputs++;
  else if (c.class === 'declared') n.declaredDivergences++;
  else {
    n.undeclaredDivergences++;
    if (c.reason === 'outsideClass') n.outsideClass++;
    else n.violatesExpected++;
  }
  return n;
}

export type Verdict = 'equivalent' | 'diverged' | 'inconclusive';

/** R11.6 and R5.5/5.6. */
export function verdictFor(t: Tally, hasContract: boolean, functionsTested: number): Verdict {
  if (t.undeclaredDivergences > 0) return 'diverged';
  if (functionsTested === 0 || t.total === 0) return 'inconclusive';
  if (hasContract && t.inClassRuns === 0) return 'inconclusive';
  return 'equivalent';
}
