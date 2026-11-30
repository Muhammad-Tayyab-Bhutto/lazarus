import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { resolve } from 'node:path';
import { exorcise } from './runner';
import { benignPath, withContract } from './generators';
import type { DivergenceContract } from '../schemas';

const fx = (n: string) => resolve(import.meta.dirname, '__fixtures__', n);
const side = (n: string) => ({ entry: fx(n), readRoot: fx(n) });

const contract: DivergenceContract = {
  id: 'CVE-2020-8203',
  description: 'Prototype pollution via set()',
  fn: 'set',
  predicate: { kind: 'path-contains', arg: 1, segments: ['__proto__', 'constructor', 'prototype'] },
  expected: { reference: 'set-stop-at-unsafe-key', invariants: ['no-prototype-pollution'], description: 'Unsafe keys are not traversed' },
};

const KEYS = ['a', 'b', 'c', '0', '1'];
const tree = fc.letrec<{ node: unknown }>((tie) => ({
  node: fc.oneof({ depthSize: 'small' }, fc.integer(), fc.string({ maxLength: 4 }), fc.constant(null), fc.boolean(),
    fc.array(tie('node'), { maxLength: 3 }), fc.dictionary(fc.constantFrom(...KEYS), tie('node'), { maxKeys: 3 })),
})).node;
const obj = fc.dictionary(fc.constantFrom(...KEYS), tree, { maxKeys: 3 });
const base = fc.tuple(obj, benignPath(contract), fc.jsonValue()) as fc.Arbitrary<unknown[]>;
const args = withContract(contract, base, (p) => fc.tuple(obj, fc.constant(p), fc.jsonValue()) as fc.Arbitrary<unknown[]>);
const run = (o: string, r: string, c?: DivergenceContract) =>
  exorcise({ original: side(o), revived: side(r), functions: [{ name: 'set', args }], contract: c, seed: 1234, numRuns: 400 });

describe('exorcise (real sandboxed child processes)', () => {
  it('self vs self WITHOUT a contract is equivalent with zero divergences of any kind', async () => {
    const r = await run('vulnerable-set', 'vulnerable-set');
    expect(r.verdict).toBe('equivalent');
    expect(r.counts).toEqual({ equivalentInputs: 400, declaredDivergences: 0, undeclaredDivergences: 0 });
  }, 90_000);

  it('an unpatched build can never be certified against a contract, even though it matches the original exactly', async () => {
    const r = await run('vulnerable-set', 'vulnerable-set', contract);
    expect(r.verdict).toBe('diverged');
    expect(r.counts.declaredDivergences).toBe(0);
    expect(r.undeclaredBreakdown!.violatesExpected).toBeGreaterThan(0);
  }, 90_000);

  it('a partial fix (blocks __proto__ only) is rejected because constructor.prototype paths still pollute', async () => {
    const r = await run('vulnerable-set', 'partial-fix-set', contract);
    expect(r.verdict).toBe('diverged');
    expect(r.undeclaredBreakdown!.violatesExpected).toBeGreaterThan(0);
  }, 90_000);

  it('vulnerable vs fixed WITH the contract: divergences are declared, none undeclared, and an attack example is kept', async () => {
    const r = await run('vulnerable-set', 'fixed-set', contract);
    expect(r.counts.undeclaredDivergences).toBe(0);
    expect(r.counts.declaredDivergences).toBeGreaterThan(20);
    expect(r.verdict).toBe('equivalent');
    expect(r.counts.equivalentInputs + r.counts.declaredDivergences).toBe(r.totalRuns);
    expect(r.contractExample).toBeDefined();
    expect(r.contractExample!.original.pollution?.length).toBeGreaterThan(0);
    expect(r.contractExample!.revived.pollution).toBeUndefined();
  }, 90_000);

  it('vulnerable vs fixed WITHOUT the contract: every divergence is undeclared and the run is diverged', async () => {
    const r = await run('vulnerable-set', 'fixed-set');
    expect(r.verdict).toBe('diverged');
    expect(r.counts.declaredDivergences).toBe(0);
    expect(r.counts.undeclaredDivergences).toBeGreaterThan(0);
    expect(r.functions[0]!.counterexample).toBeDefined();
  }, 90_000);

  it('a behavior change outside the class is undeclared even with the contract', async () => {
    const r = await run('vulnerable-set', 'buggy-set', contract);
    expect(r.verdict).toBe('diverged');
    expect(r.undeclaredBreakdown!.outsideClass).toBeGreaterThan(0);
  }, 90_000);

  it('a fix that differs from the expected behavior inside the class is undeclared (violatesExpected)', async () => {
    const r = await run('vulnerable-set', 'overblocking-set', contract);
    expect(r.verdict).toBe('diverged');
    expect(r.undeclaredBreakdown!.violatesExpected).toBeGreaterThan(0);
  }, 90_000);

  it('is reproducible: the same seed gives identical counts', async () => {
    const [a, b] = [await run('vulnerable-set', 'fixed-set', contract), await run('vulnerable-set', 'fixed-set', contract)];
    expect(a.counts).toEqual(b.counts);
  }, 120_000);
});
