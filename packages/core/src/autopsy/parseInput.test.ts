import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { parseInput } from './parseInput';

const cases: [string, string][] = [
  ['left-pad', 'left-pad'],
  ['@scope/name', '@scope/name'],
  ['Left-Pad', 'left-pad'],
  ['https://github.com/o/r', 'github.com/o/r'],
  ['https://github.com/o/r.git', 'github.com/o/r'],
  ['git+https://github.com/o/r.git', 'github.com/o/r'],
  ['git@github.com:o/r.git', 'github.com/o/r'],
  ['github:o/r', 'github.com/o/r'],
  ['github.com/o/r/tree/main/src', 'github.com/o/r'],
  ['o/r', 'github.com/o/r'],
  ['https://www.npmjs.com/package/left-pad', 'left-pad'],
  ['https://www.npmjs.com/package/@scope/name/v/1.0.0', '@scope/name'],
];

describe('parseInput', () => {
  it.each(cases)('parses %s', (input, canonical) => {
    const r = parseInput(input);
    expect(r.ok && r.value.canonical).toBe(canonical);
  });

  it.each(['', '   ', 'has space', 'https://example.com/x', 'https://github.com/o', '../..', '@/x', 'a/b/c', '..'])(
    'rejects %j',
    (input) => expect(parseInput(input).ok).toBe(false),
  );

  it('rejects non-strings', () => {
    for (const v of [null, undefined, 1, {}, []]) expect(parseInput(v).ok).toBe(false);
  });

  it('never throws on arbitrary input', () => {
    fc.assert(fc.property(fc.anything(), (x) => { parseInput(x); return true; }));
    fc.assert(fc.property(fc.string({ unit: 'binary' }), (x) => { parseInput(x); return true; }));
  });

  it('canonical output re-parses to itself', () => {
    const interesting = fc.oneof(
      fc.string(),
      fc.constantFrom('https://github.com/', 'github.com/', '@', 'git@github.com:', 'https://www.npmjs.com/package/').chain((p) =>
        fc.string({ maxLength: 20 }).map((s) => p + s),
      ),
      fc.tuple(fc.stringMatching(/^[a-zA-Z0-9-]{1,10}$/), fc.stringMatching(/^[a-zA-Z0-9._-]{1,10}$/), fc.constantFrom('', '.git', '.git.git')).map(
        ([o, r, suf]) => `https://github.com/${o}/${r}${suf}`,
      ),
    );
    fc.assert(
      fc.property(interesting, (x) => {
        const a = parseInput(x);
        if (!a.ok) return true;
        const b = parseInput(a.value.canonical);
        return b.ok && JSON.stringify(b.value) === JSON.stringify(a.value);
      }),
      { numRuns: 2000 },
    );
  });
});
