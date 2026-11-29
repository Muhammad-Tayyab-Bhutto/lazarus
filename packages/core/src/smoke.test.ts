import { describe, it, expect } from 'vitest';
import fc from 'fast-check';

describe('smoke', () => {
  it('fast-check runs', () => {
    fc.assert(fc.property(fc.integer(), fc.integer(), (a, b) => a + b === b + a));
    expect(true).toBe(true);
  });
});
