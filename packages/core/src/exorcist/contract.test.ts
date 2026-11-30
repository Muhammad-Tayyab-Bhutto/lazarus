import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import type { DivergenceContract, Outcome } from '../schemas';
import { addToTally, classify, emptyTally, matchesPredicate, pathSegments, verdictFor } from './contract';
import { attackPath, benignPath, benignSegments, renderPath, withContract } from './generators';
import { outcomeEquals } from './outcome';

const contract: DivergenceContract = {
  id: 'CVE-2020-8203',
  description: 'Prototype pollution via set()',
  fn: 'set',
  predicate: { kind: 'path-contains', arg: 1, segments: ['__proto__', 'constructor', 'prototype'] },
  expected: { reference: 'set-stop-at-unsafe-key', invariants: ['no-prototype-pollution'], description: 'unsafe keys are not traversed' },
};

const json = fc.jsonValue();
const pollution = fc.option(fc.array(fc.constantFrom('polluted', 'x', 'y'), { maxLength: 2 }), { nil: undefined });
const outcome: fc.Arbitrary<Outcome> = fc.oneof(
  fc.record({ kind: fc.constant('value' as const), value: json, argsAfter: fc.option(json, { nil: undefined }), pollution }),
  fc.record({ kind: fc.constant('throw' as const), name: fc.constantFrom('TypeError', 'Error'), message: fc.string({ maxLength: 8 }), pollution }),
) as fc.Arbitrary<Outcome>;
const anyPath = fc.oneof(attackPath(contract), benignPath(contract));
const args = fc.tuple(fc.object(), anyPath, json) as fc.Arbitrary<unknown[]>;
const forms = ['dotted', 'bracket', 'quoted', 'array'] as const;

describe('pathSegments / matchesPredicate', () => {
  it('round-trips every rendered form', () => {
    fc.assert(fc.property(fc.array(benignSegments(), { minLength: 1, maxLength: 5 }), fc.constantFrom(...forms), (segs, form) =>
      JSON.stringify(pathSegments(renderPath(segs, form))) === JSON.stringify(segs)));
  });

  it('recognizes unsafe segments at any position in every form', () => {
    fc.assert(fc.property(attackPath(contract), (p) => matchesPredicate(contract, [{}, p, 1])), { numRuns: 1000 });
  });

  it('never flags benign paths', () => {
    fc.assert(fc.property(benignPath(contract), (p) => !matchesPredicate(contract, [{}, p, 1])), { numRuns: 1000 });
  });

  it.each([
    ['a.__proto__.b', true], ['a["__proto__"].b', true], ["a['constructor'].prototype", true], ['a[__proto__]', true],
    [['a', 'prototype'], true], ['__proto__', true], ['a.b.c', false], ['a[0].b', false], ['__proto__x.y', false], [['protoX'], false],
  ])('example %j -> %s', (p, expected) => expect(matchesPredicate(contract, [{}, p, 1])).toBe(expected));

  it('ignores non-path arguments without throwing', () => {
    fc.assert(fc.property(fc.anything(), (x) => { matchesPredicate(contract, [{}, x, 1]); return true; }));
    expect(matchesPredicate(contract, [])).toBe(false);
  });
});

describe('classify', () => {
  const inClassArgs = attackPath(contract).map((p) => [{}, p, 1] as unknown[]);
  const outClassArgs = benignPath(contract).map((p) => [{}, p, 1] as unknown[]);
  const clean = (o: Outcome): Outcome => ({ ...o, pollution: [] });

  it('outside the class, equal outcomes are never divergences, whatever the contract', () => {
    fc.assert(fc.property(outClassArgs, outcome, fc.option(outcome, { nil: undefined }), fc.boolean(), (a, o, exp, withC) =>
      classify(withC ? contract : undefined, a, o, structuredClone(o), exp).class === 'equivalent'));
  });

  it('is total and exclusive', () => {
    fc.assert(fc.property(args, outcome, outcome, fc.option(outcome, { nil: undefined }), (a, o, r, exp) => {
      const c = classify(contract, a, o, r, exp);
      return (['equivalent', 'declared', 'undeclared'] as const).includes(c.class) && (c.class === 'undeclared') === (c.reason !== undefined);
    }));
  });

  it('without a contract every divergence is undeclared', () => {
    fc.assert(fc.property(args, outcome, outcome, (a, o, r) => {
      const c = classify(undefined, a, o, r, r);
      return outcomeEquals(o, r) ? c.class === 'equivalent' : c.class === 'undeclared' && c.reason === 'outsideClass';
    }));
  });

  it('a divergence outside the declared class is undeclared even if it matches expected', () => {
    fc.assert(fc.property(outClassArgs, outcome, outcome, (a, o, r) =>
      outcomeEquals(o, r) || classify(contract, a, o, r, r).class === 'undeclared'));
  });

  it('in class: revived equals expected and is clean, original differs -> declared', () => {
    fc.assert(fc.property(inClassArgs, outcome, outcome, (a, o, r) => {
      const rv = clean(r); const orig: Outcome = { ...o, pollution: ['polluted'] };
      return classify(contract, a, orig, rv, rv).class === 'declared';
    }));
  });

  it('in class: original, revived and expected all agree and are clean -> equivalent', () => {
    fc.assert(fc.property(inClassArgs, outcome, (a, o) => {
      const c = clean(o);
      return classify(contract, a, c, structuredClone(c), structuredClone(c)).class === 'equivalent';
    }));
  });

  it('in class: revived that does not match expected is undeclared (violatesExpected)', () => {
    fc.assert(fc.property(inClassArgs, outcome, outcome, outcome, (a, o, r, exp) => {
      fc.pre(!outcomeEquals(clean(r), exp));
      const c = classify(contract, a, o, clean(r), exp);
      return c.class === 'undeclared' && c.reason === 'violatesExpected';
    }));
  });

  it('in class: a revived build that is vulnerable exactly like the original is undeclared, not equivalent', () => {
    fc.assert(fc.property(inClassArgs, outcome, outcome, (a, o, exp) => {
      const vulnerable: Outcome = { ...o, pollution: ['Object.prototype.polluted'] };
      const c = classify(contract, a, vulnerable, structuredClone(vulnerable), exp);
      return c.class === 'undeclared' && c.reason === 'violatesExpected';
    }));
  });

  it('in class: a revived outcome that still pollutes is never declared, even when it equals expected', () => {
    fc.assert(fc.property(inClassArgs, outcome, (a, o) => {
      const dirty: Outcome = { ...o, pollution: ['polluted'] };
      return classify(contract, a, { kind: 'value', value: 'different-marker' }, dirty, dirty).class === 'undeclared';
    }));
  });

  it('in class: a missing expected outcome makes every input undeclared', () => {
    fc.assert(fc.property(inClassArgs, outcome, outcome, (a, o, r) =>
      classify(contract, a, o, r, undefined).class === 'undeclared' && classify(contract, a, o, structuredClone(o), undefined).class === 'undeclared'));
  });
});

describe('tally and verdict', () => {
  const run = (items: { c: 'equivalent' | 'declared' | 'undeclared'; inClass: boolean; reason?: 'outsideClass' | 'violatesExpected' }[]) =>
    items.reduce((t, i) => addToTally(t, { class: i.c, reason: i.reason }, i.inClass), emptyTally());
  const item = fc.record({
    c: fc.constantFrom('equivalent', 'declared', 'undeclared'),
    inClass: fc.boolean(),
    reason: fc.constantFrom('outsideClass', 'violatesExpected'),
  }) as fc.Arbitrary<{ c: 'equivalent' | 'declared' | 'undeclared'; inClass: boolean; reason: 'outsideClass' | 'violatesExpected' }>;

  it('the three counts always sum to the total', () => {
    fc.assert(fc.property(fc.array(item), (items) => {
      const t = run(items);
      return t.equivalentInputs + t.declaredDivergences + t.undeclaredDivergences === t.total && t.total === items.length
        && t.outsideClass + t.violatesExpected === t.undeclaredDivergences;
    }));
  });

  it('any undeclared divergence forces verdict diverged', () => {
    fc.assert(fc.property(fc.array(item), fc.boolean(), (items, hasC) => {
      const t = run(items);
      return (verdictFor(t, hasC, 1) === 'diverged') === (t.undeclaredDivergences > 0);
    }));
  });

  it('equivalent requires the declared class to have been exercised', () => {
    const none = run([{ c: 'equivalent', inClass: false }, { c: 'equivalent', inClass: false }]);
    expect(verdictFor(none, true, 1)).toBe('inconclusive');
    expect(verdictFor(none, false, 1)).toBe('equivalent');
    const some = run([{ c: 'equivalent', inClass: false }, { c: 'declared', inClass: true }]);
    expect(verdictFor(some, true, 1)).toBe('equivalent');
    expect(verdictFor(some, true, 0)).toBe('inconclusive');
    expect(verdictFor(emptyTally(), false, 1)).toBe('inconclusive');
  });
});

describe('generators exercise the declared class', () => {
  it('withContract yields at least 25% in-class inputs (R11.7) and all three path forms', () => {
    const base = fc.tuple(fc.object(), benignPath(contract), fc.integer()) as fc.Arbitrary<unknown[]>;
    const arb = withContract(contract, base, (p) => fc.tuple(fc.object(), fc.constant(p), fc.integer()) as fc.Arbitrary<unknown[]>);
    const sample = fc.sample(arb, { numRuns: 3000, seed: 42 });
    const inClass = sample.filter((a) => matchesPredicate(contract, a));
    expect(inClass.length / sample.length).toBeGreaterThanOrEqual(0.25);
    const forms = new Set(inClass.map((a) => (Array.isArray(a[1]) ? 'array' : /\["/.test(a[1] as string) ? 'quoted' : /\[/.test(a[1] as string) ? 'bracket' : 'dotted')));
    expect(forms).toEqual(new Set(['array', 'quoted', 'bracket', 'dotted']));
    const positions = new Set(inClass.map((a) => {
      const s = pathSegments(a[1]); const i = s.findIndex((x) => contract.predicate.segments.includes(x));
      return i === 0 ? 'first' : i === s.length - 1 ? 'last' : 'middle';
    }));
    expect(positions).toEqual(new Set(['first', 'middle', 'last']));
  });
});
