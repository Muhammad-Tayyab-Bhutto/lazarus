import { createRequire } from 'node:module';
import type { Outcome } from '../schemas';

const require = createRequire(import.meta.url);
const codec = require('./codec.cjs') as { encode(v: unknown): unknown; decode(w: unknown): unknown };

export const encode = codec.encode;
export const decode = codec.decode;

/** Decodes a worker outcome (wire format) into an Outcome with real JS values. */
export function decodeOutcome(w: any): Outcome {
  const base = { ...(w.argsAfter !== undefined ? { argsAfter: decode(w.argsAfter) } : {}), ...(w.pollution ? { pollution: w.pollution as string[] } : {}) };
  return w.kind === 'throw'
    ? { kind: 'throw', name: w.name, message: w.message, ...base }
    : { kind: 'value', value: decode(w.value), ...base };
}
