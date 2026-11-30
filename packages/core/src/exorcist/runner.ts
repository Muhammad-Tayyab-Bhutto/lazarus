import fc from 'fast-check';
import { exorcismResultSchema, type Classification, type ContractExample, type DivergenceContract, type ExorcismResult, type Outcome } from '../schemas';
import { addToTally, classify, emptyTally, matchesPredicate, verdictFor, type Tally } from './contract';
import { outcomeEquals } from './outcome';
import { references } from './references';
import { Side, type SideOptions } from './side';
import { encode } from './wire';

export interface FunctionSpec {
  name: string;
  /** Generates the argument tuple. Use `withContract(...)` so the declared class is exercised. */
  args: fc.Arbitrary<unknown[]>;
}

export interface ExorciseOptions {
  original: SideOptions;
  revived: SideOptions;
  functions: FunctionSpec[];
  contract?: DivergenceContract;
  seed: number;
  numRuns: number;
  onProgress?: (fn: string, done: number, total: number) => void;
}

interface Evaluation {
  cls: Classification;
  reason?: 'outsideClass' | 'violatesExpected';
  inClass: boolean;
  original: Outcome;
  revived: Outcome;
  expected?: Outcome;
}

const wireOutcome = (o: Outcome): Outcome =>
  (o.kind === 'value'
    ? { ...o, value: encode(o.value), ...(o.argsAfter !== undefined ? { argsAfter: encode(o.argsAfter) } : {}) }
    : { ...o, ...(o.argsAfter !== undefined ? { argsAfter: encode(o.argsAfter) } : {}) }) as Outcome;

export async function exorcise(opts: ExorciseOptions): Promise<ExorcismResult> {
  const original = new Side(opts.original);
  const revived = new Side(opts.revived);
  await Promise.all([original.start(), revived.start()]);
  try {
    return await run(opts, original, revived);
  } finally {
    original.stop();
    revived.stop();
  }
}

async function run(opts: ExorciseOptions, original: Side, revived: Side): Promise<ExorcismResult> {
  const { contract } = opts;
  const total = emptyTally();
  const totals: Tally = total;
  let agg = totals;
  const functions: ExorcismResult['functions'] = [];
  let contractExample: ContractExample | undefined;
  let testedFns = 0;

  for (const spec of opts.functions) {
    const contractHere = contract && contract.fn === spec.name ? contract : undefined;

    const evaluate = async (args: unknown[]): Promise<Evaluation> => {
      const [o, r] = await Promise.all([original.call(spec.name, args), revived.call(spec.name, args)]);
      const inClass = !!contractHere && matchesPredicate(contractHere, args);
      let expected: Outcome | undefined;
      if (contractHere && inClass && !outcomeEquals(o, r)) {
        const ref = references[contractHere.expected.reference];
        expected = ref ? await ref(args, (a) => original.call(spec.name, a), contractHere.predicate.segments) : undefined;
      }
      const c = classify(contractHere, args, o, r, expected);
      return { cls: c.class, reason: c.reason, inClass, original: o, revived: r, expected };
    };

    if (!original.exports.includes(spec.name)) {
      functions.push({ name: spec.name, status: 'skipped', numRuns: 0, equivalentInputs: 0, declaredDivergences: 0, undeclaredDivergences: 0, skipReason: 'not exported by the original' });
      continue;
    }

    // Determinism probe: the original must agree with itself.
    const probe = fc.sample(spec.args, { numRuns: 12, seed: opts.seed });
    let deterministic = true;
    for (const a of probe) {
      const [x, y] = [await original.call(spec.name, a), await original.call(spec.name, a)];
      if (!outcomeEquals(x, y)) { deterministic = false; break; }
    }
    if (!deterministic) {
      functions.push({ name: spec.name, status: 'skipped', numRuns: 0, equivalentInputs: 0, declaredDivergences: 0, undeclaredDivergences: 0, skipReason: 'non-deterministic (original disagrees with itself)' });
      continue;
    }
    testedFns++;

    // Phase 1: count exactly numRuns inputs. The property never fails, so fast-check does no shrinking here.
    let tally = emptyTally();
    let firstUndeclared: { args: unknown[]; ev: Evaluation } | undefined;
    let done = 0;
    await fc.assert(
      fc.asyncProperty(spec.args, async (args) => {
        const ev = await evaluate(args);
        tally = addToTally(tally, { class: ev.cls, reason: ev.reason }, ev.inClass);
        if (ev.cls === 'undeclared' && !firstUndeclared) firstUndeclared = { args, ev };
        opts.onProgress?.(spec.name, ++done, opts.numRuns);
        return true;
      }),
      { seed: opts.seed, numRuns: opts.numRuns, endOnFailure: true },
    );

    // Phase 2: shrink the first undeclared divergence (same seed, so it is found again).
    let counterexample: ExorcismResult['functions'][number]['counterexample'];
    if (tally.undeclaredDivergences > 0) {
      const res = await fc.check(
        fc.asyncProperty(spec.args, async (args) => (await evaluate(args)).cls !== 'undeclared'),
        { seed: opts.seed, numRuns: opts.numRuns },
      );
      const args = (res.failed ? res.counterexample![0] : firstUndeclared!.args) as unknown[];
      const ev = await evaluate(args);
      counterexample = { input: encode(args), original: wireOutcome(ev.original), revived: wireOutcome(ev.revived), shrinks: res.failed ? res.numShrinks : 0 };
    }

    // Phase 3: keep one shrunk blocked attack for the certificate. Prefer one where the original actually polluted
    // Object.prototype (the real exploit); fall back to any declared divergence.
    if (contractHere && tally.declaredDivergences > 0 && !contractExample) {
      for (const requirePollution of [true, false]) {
        const res = await fc.check(
          fc.asyncProperty(spec.args, async (args) => {
            const ev = await evaluate(args);
            return !(ev.cls === 'declared' && (!requirePollution || (ev.original.pollution?.length ?? 0) > 0));
          }),
          { seed: opts.seed, numRuns: opts.numRuns },
        );
        if (!res.failed) continue;
        const args = res.counterexample![0] as unknown[];
        const ev = await evaluate(args);
        if (ev.cls === 'declared' && ev.expected) {
          contractExample = { input: encode(args), original: wireOutcome(ev.original), revived: wireOutcome(ev.revived), expected: wireOutcome(ev.expected), shrinks: res.numShrinks };
          break;
        }
      }
    }

    functions.push({
      name: spec.name,
      status: tally.undeclaredDivergences > 0 ? 'fail' : 'pass',
      numRuns: tally.total,
      equivalentInputs: tally.equivalentInputs,
      declaredDivergences: tally.declaredDivergences,
      undeclaredDivergences: tally.undeclaredDivergences,
      ...(counterexample ? { counterexample } : {}),
    });
    agg = {
      total: agg.total + tally.total,
      equivalentInputs: agg.equivalentInputs + tally.equivalentInputs,
      declaredDivergences: agg.declaredDivergences + tally.declaredDivergences,
      undeclaredDivergences: agg.undeclaredDivergences + tally.undeclaredDivergences,
      outsideClass: agg.outsideClass + tally.outsideClass,
      violatesExpected: agg.violatesExpected + tally.violatesExpected,
      inClassRuns: agg.inClassRuns + tally.inClassRuns,
    };
  }

  const result: ExorcismResult = {
    seed: opts.seed,
    verdict: verdictFor(agg, !!contract, testedFns),
    totalRuns: agg.total,
    counts: { equivalentInputs: agg.equivalentInputs, declaredDivergences: agg.declaredDivergences, undeclaredDivergences: agg.undeclaredDivergences },
    ...(agg.undeclaredDivergences ? { undeclaredBreakdown: { outsideClass: agg.outsideClass, violatesExpected: agg.violatesExpected } } : {}),
    ...(contract ? { contract } : {}),
    ...(contractExample ? { contractExample } : {}),
    functions,
  };
  return exorcismResultSchema.parse(result);
}
