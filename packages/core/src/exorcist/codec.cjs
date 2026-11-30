'use strict';
// Tagged-JSON wire format that preserves what JSON drops: undefined, NaN, +-Infinity, -0, bigint, Date, RegExp,
// Map, Set, functions, symbols, own "__proto__" keys. Used by both the harness and the sandboxed worker.
const T = '$lz';
const def = (o, k, v) => Object.defineProperty(o, k, { value: v, enumerable: true, writable: true, configurable: true });

function encode(v, seen = new WeakSet()) {
  switch (typeof v) {
    case 'undefined': return { [T]: 'undef' };
    case 'number':
      if (Number.isNaN(v)) return { [T]: 'nan' };
      if (v === Infinity) return { [T]: 'inf' };
      if (v === -Infinity) return { [T]: '-inf' };
      if (Object.is(v, -0)) return { [T]: '-0' };
      return v;
    case 'bigint': return { [T]: 'big', v: v.toString() };
    case 'function': return { [T]: 'fn', v: v.name || 'anonymous' };
    case 'symbol': return { [T]: 'sym', v: String(v.description ?? '') };
    case 'string': case 'boolean': return v;
  }
  if (v === null) return null;
  if (seen.has(v)) return { [T]: 'circular' };
  seen.add(v);
  try {
    if (v instanceof Date) return { [T]: 'date', v: Number.isNaN(v.getTime()) ? null : v.toISOString() };
    if (v instanceof RegExp) return { [T]: 're', s: v.source, f: v.flags };
    if (v instanceof Map) return { [T]: 'map', v: [...v].map(([k, x]) => [encode(k, seen), encode(x, seen)]) };
    if (v instanceof Set) return { [T]: 'set', v: [...v].map((x) => encode(x, seen)) };
    if (v instanceof Error) return { [T]: 'err', name: v.name, message: v.message };
    if (Array.isArray(v)) {
      const out = [];
      for (let i = 0; i < v.length; i++) out.push(i in v ? encode(v[i], seen) : { [T]: 'hole' });
      return out;
    }
    const out = {};
    for (const k of Object.keys(v)) {
      let x; try { x = v[k]; } catch { x = '[Getter threw]'; }
      def(out, k, encode(x, seen));
    }
    const proto = Object.getPrototypeOf(v);
    // Prototype chains matter to libraries that distinguish own from inherited properties.
    if (proto === null) return { [T]: 'nullproto', own: out };
    if (proto !== Object.prototype && proto !== Array.prototype) return { [T]: 'inh', own: out, proto: encode(proto, seen) };
    if (T in out) return { [T]: 'esc', v: out };
    return out;
  } finally { seen.delete(v); }
}

function decode(w) {
  if (w === null || typeof w !== 'object') return w;
  if (Array.isArray(w)) {
    const out = new Array(w.length);
    w.forEach((x, i) => { if (!(x && typeof x === 'object' && x[T] === 'hole')) out[i] = decode(x); });
    return out;
  }
  const tag = Object.prototype.hasOwnProperty.call(w, T) ? w[T] : undefined;
  switch (tag) {
    case undefined: break;
    case 'undef': return undefined;
    case 'nan': return NaN;
    case 'inf': return Infinity;
    case '-inf': return -Infinity;
    case '-0': return -0;
    case 'big': return BigInt(w.v);
    case 'date': return w.v === null ? new Date(NaN) : new Date(w.v);
    case 're': return new RegExp(w.s, w.f);
    case 'map': return new Map(w.v.map(([k, x]) => [decode(k), decode(x)]));
    case 'set': return new Set(w.v.map(decode));
    case 'fn': { const f = function () {}; Object.defineProperty(f, 'name', { value: w.v }); return f; }
    case 'sym': return Symbol(w.v);
    case 'err': { const e = new Error(w.message); e.name = w.name; return e; }
    case 'circular': return '[Circular]';
    case 'nullproto': { const o = Object.create(null); for (const k of Object.keys(w.own)) def(o, k, decode(w.own[k])); return o; }
    case 'inh': { const o = Object.create(decode(w.proto)); for (const k of Object.keys(w.own)) def(o, k, decode(w.own[k])); return o; }
    case 'esc': { const o = {}; for (const k of Object.keys(w.v)) def(o, k, decode(w.v[k])); return o; }
    default: break;
  }
  const out = {};
  for (const k of Object.keys(w)) def(out, k, decode(w[k]));
  return out;
}
module.exports = { encode, decode };
