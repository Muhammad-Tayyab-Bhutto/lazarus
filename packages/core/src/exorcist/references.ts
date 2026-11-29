import type { Outcome } from '../schemas';
import { pathSegments } from './contract';

export type Reference = (args: unknown[], callOriginal: (args: unknown[]) => Promise<Outcome>, segments: string[]) => Promise<Outcome>;

const SENTINEL = '__lazarus_sentinel__';
const own = (o: unknown, k: string) => o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);

function removeSentinel(root: unknown, prefix: string[]) {
  let cur: any = root;
  for (const k of prefix) { if (!own(cur, k)) return; cur = cur[k]; }
  if (own(cur, SENTINEL)) delete cur[SENTINEL];
}

/**
 * Upstream fix for lodash.set (CVE-2020-8203): walk the path, create intermediates, and stop (return the object
 * untouched from there) at the first `__proto__` / `constructor` / `prototype` segment.
 * Computed from the *original* implementation: call it with the safe prefix plus a sentinel key, then remove the sentinel.
 */
export const setStopAtUnsafeKey: Reference = async (args, callOriginal, unsafe) => {
  const segs = pathSegments(args[1]);
  const idx = segs.findIndex((s) => unsafe.includes(s));
  const prefix = segs.slice(0, idx);
  if (prefix.length === 0) {
    // Nothing is traversed: the object is returned unchanged.
    return { kind: 'value', value: args[0], argsAfter: args };
  }
  const o = await callOriginal([args[0], [...prefix, SENTINEL], args[2]]);
  if (o.kind !== 'value') return o;
  removeSentinel(o.value, prefix);
  const after = Array.isArray(o.argsAfter) ? [...o.argsAfter] : undefined;
  if (after) { removeSentinel(after[0], prefix); after[1] = args[1]; }
  return { kind: 'value', value: o.value, ...(after ? { argsAfter: after } : {}) };
};

export const references: Record<string, Reference> = { 'set-stop-at-unsafe-key': setStopAtUnsafeKey };
