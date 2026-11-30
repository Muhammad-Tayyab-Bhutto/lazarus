'use strict';
// Runs inside `node --permission` (no network, no child processes, read-only fs).
// Protocol: one JSON object per line on stdin {id, fn, args}; one per line on stdout {id, outcome}.
const readline = require('node:readline');
const { encode, decode } = require('./codec.cjs');
const target = process.argv[2];

let mod;
let loadError;
try { mod = require(target); } catch (e) { loadError = e; }

// Shared mutable globals a library could pollute. `constructor.x = v` paths reach the constructors, not just the prototypes.
const PROTOS = [['Object.prototype', Object.prototype], ['Array.prototype', Array.prototype], ['Function.prototype', Function.prototype], ['Object', Object], ['Array', Array], ['Function', Function]];
const snapshot = () => PROTOS.map(([, p]) => new Set(Reflect.ownKeys(p)));

function pollutionSince(before) {
  const found = [];
  PROTOS.forEach(([name, p], i) => {
    for (const k of Reflect.ownKeys(p)) if (!before[i].has(k)) { found.push(`${name}.${String(k)}`); try { delete p[k]; } catch {} }
  });
  return found.sort();
}

function resolve(fn) {
  if (fn === 'default') return [mod, undefined];
  let owner, cur = mod;
  for (const part of fn.split('.')) { owner = cur; cur = cur?.[part]; }
  return [cur, owner];
}

async function call(req) {
  if (loadError) return { kind: 'throw', name: 'LoadError', message: String(loadError.message).slice(0, 200) };
  const args = decode(req.args);
  const before = snapshot();
  let outcome;
  try {
    const [f, owner] = resolve(req.fn);
    if (typeof f !== 'function') throw new TypeError(`export "${req.fn}" is not a function`);
    let value = f.apply(owner, args);
    if (value && typeof value.then === 'function') value = await value;
    outcome = { kind: 'value', value: encode(value) };
  } catch (e) {
    outcome = { kind: 'throw', name: String(e?.name ?? 'Error'), message: String(e?.message ?? e) };
  }
  try { outcome.argsAfter = encode(args); } catch { /* ignore */ }
  const pollution = pollutionSince(before);
  if (pollution.length) outcome.pollution = pollution;
  return outcome;
}

readline.createInterface({ input: process.stdin }).on('line', async (line) => {
  const req = JSON.parse(line);
  const outcome = await call(req);
  process.stdout.write(JSON.stringify({ id: req.id, outcome }) + '\n');
});
process.stdout.write(JSON.stringify({ id: 0, ready: true, exports: loadError ? [] : exportsOf(mod) }) + '\n');

function exportsOf(m) {
  const out = [];
  if (typeof m === 'function') out.push('default');
  if (m && (typeof m === 'object' || typeof m === 'function'))
    for (const k of Object.keys(m)) {
      try {
        if (typeof m[k] === 'function') {
          out.push(k);
          // one level of nested functions, e.g. `withInheritedProps.get`
          for (const k2 of Object.keys(m[k])) if (typeof m[k][k2] === 'function') out.push(`${k}.${k2}`);
        }
      } catch {}
    }
  return out;
}
