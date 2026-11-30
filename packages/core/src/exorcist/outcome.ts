import type { Outcome } from '../schemas';

/** Deep equality for decoded call results. NaN equals NaN. -0 equals 0 (documented). Prototypes are ignored. */
export function deepEqual(a: unknown, b: unknown, seen = new WeakMap<object, object>()): boolean {
  if (Object.is(a, b) || a === b) return true;
  if (typeof a === 'number' && typeof b === 'number') return Number.isNaN(a) && Number.isNaN(b);
  // Functions cross the wire as stubs; two functions are the same observable value if they share a name.
  if (typeof a === 'function' && typeof b === 'function') return a.name === b.name;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (seen.get(a) === b) return true;
  seen.set(a, b);
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (a instanceof Date || b instanceof Date) return a instanceof Date && b instanceof Date && Object.is(a.getTime(), b.getTime());
  if (a instanceof RegExp || b instanceof RegExp) return a instanceof RegExp && b instanceof RegExp && String(a) === String(b);
  if (Array.isArray(a)) {
    const bb = b as unknown[];
    if (a.length !== bb.length) return false;
    // holes and explicit undefined are distinguished through key comparison below
  }
  const ka = Object.keys(a).sort();
  const kb = Object.keys(b).sort();
  if (ka.length !== kb.length) return false;
  for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return false;
  return ka.every((k) => deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], seen));
}

const samePollution = (a?: string[], b?: string[]) =>
  deepEqual([...(a ?? [])].sort(), [...(b ?? [])].sort());

/** Equality of observable behavior: result (or thrown error name+message), mutated arguments, and pollution. */
export function outcomeEquals(a: Outcome, b: Outcome): boolean {
  if (a.kind !== b.kind) return false;
  if (!samePollution(a.pollution, b.pollution)) return false;
  if (!deepEqual(a.argsAfter, b.argsAfter)) return false;
  if (a.kind === 'throw' && b.kind === 'throw') return a.name === b.name && a.message === b.message;
  if (a.kind === 'value' && b.kind === 'value') return deepEqual(a.value, b.value);
  return false;
}
