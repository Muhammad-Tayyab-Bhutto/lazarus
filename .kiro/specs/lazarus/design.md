# Design: LAZARUS MVP

## Architecture
```mermaid
flowchart LR
  subgraph Local["Local (Kiro CLI / Crew)"]
    C[Coroner] --> M[Medium] --> S[Surgeon] --> E[Exorcist] --> U[Undertaker]
    C & M & S & E & U -->|append events| RL[(runs/pkg/ts.json)]
    E --> CERT[(certificate JSON)]
    MCP[MCP server: autopsy / exorcise / certify]
    GH[GitHub MCP]
    U -.after approval.-> GH
  end
  subgraph Core["packages/core"]
    AU[autopsy] --- EX[exorcist] --- CE[certificate]
  end
  MCP --> Core
  subgraph Web["apps/web (Vercel)"]
    P1["/ intake"] --> A1["POST /api/autopsy"]
    P2["/slab/[pkg]"]
    P3["/run/[pkg]/[id]"] --> A2["GET /api/runs/..."]
    P4["/cert/[pkg]/[id]"]
  end
  A1 --> AU
  AU --> GHR[GitHub REST]
  AU --> NPM[registry.npmjs.org + downloads]
  AU --> OSV[api.osv.dev]
  A2 --> RL
  RL -->|committed fixtures| Web
```

**Key decision:** the hosted app does live autopsy only. Surgery/exorcism run locally; the hosted app replays committed run logs. This keeps the demo safe (no arbitrary code execution on Vercel).

## Module boundaries
| Module | Responsibility | Depends on |
|---|---|---|
| `core/autopsy` | fetch + normalize + score | fetch, cache |
| `core/autopsy/score.ts` | pure `computeVitals(data) → {score, cause}` | none |
| `core/autopsy/parseInput.ts` | pure input normalization | none |
| `core/exorcist` | load original/revived in isolated dirs, enumerate exports, run fast-check, build result | fast-check |
| `core/certificate` | pure `buildCertificate(run, exorcism)`; refuses non-equivalent | types |
| `core/runlog` | zod schema, append/validate/read | zod |
| `apps/web` | UI + thin API routes | core |
| `packages/mcp` | MCP tools wrapping core | core |

## Data shapes (packages/core/src/types.ts)
```ts
type Field<T> = { ok: true; value: T } | { ok: false; reason: string };

interface AutopsyReport {
  pkg: string; repo?: { owner: string; name: string };
  generatedAt: string;                    // ISO
  lastCommit: Field<string>;              // ISO
  lastPublish: Field<string>;
  latestVersion: Field<string>;
  deprecated: Field<boolean>;
  archived: Field<boolean>;
  ciStatus: Field<'passing'|'failing'|'none'>;
  weeklyDownloads: Field<number>;
  dependencies: Field<{ name: string; declared: string; latest: string; majorsBehind: number }[]>;
  cves: Field<{ id: string; severity: 'LOW'|'MODERATE'|'HIGH'|'CRITICAL'|'UNKNOWN'; summary: string; fixedIn?: string }[]>;
  vitals: { score: number; breakdown: Record<string, number> };   // 0..100
  causeOfDeath: 'abandoned'|'deprecated'|'vulnerable'|'build-broken'|'stale-deps'|'alive';
  evidence: string[];
}

type Bot = 'coroner'|'medium'|'surgeon'|'exorcist'|'undertaker';
interface RunEvent {
  ts: string; bot: Bot; action: string;
  status: 'started'|'ok'|'failed'|'skipped'|'awaiting-approval';
  summary: string; artifacts?: { kind: 'spec'|'diff'|'test'|'report'|'pr'; path?: string; url?: string }[];
}
interface RunLog {
  schema: 1; id: string; pkg: string; originalVersion: string; revivedVersion: string;
  startedAt: string; events: RunEvent[];
  autopsy: AutopsyReport; exorcism?: ExorcismResult;
  approval?: { by: string; at: string; confirmedPkg: string };
}

interface ExorcismResult {
  seed: number; verdict: 'equivalent'|'diverged'|'inconclusive';
  totalRuns: number;
  counts: { equivalentInputs: number; declaredDivergences: number; undeclaredDivergences: number }; // sum === totalRuns
  undeclaredBreakdown?: { outsideClass: number; violatesExpected: number };
  contract?: DivergenceContract;
  contractExample?: ContractExample;       // one shrunk blocked attack (a `declared` case)
  functions: {
    name: string; status: 'pass'|'fail'|'skipped'; numRuns: number;
    equivalentInputs: number; declaredDivergences: number; undeclaredDivergences: number;
    skipReason?: string;
    counterexample?: { input: unknown; original: Outcome; revived: Outcome; shrinks: number }; // first UNDECLARED divergence
  }[];
}
// Outcome carries observed side effects so prototype pollution is comparable and attributable.
type Outcome =
  | { kind: 'value'; value: unknown; pollution?: string[] }
  | { kind: 'throw'; name: string; message: string; pollution?: string[] };

// ---- Intentional divergence contract (R11) ----
interface DivergenceContract {
  id: string;                    // e.g. 'CVE-2020-8203'
  description: string;
  fn: string;                    // exported function the contract applies to
  predicate: { kind: 'path-contains'; arg: number; segments: string[] };  // data, not code
  expected: { reference: string; invariants: 'no-prototype-pollution'[]; description: string };
}
interface ContractExample { input: unknown; original: Outcome; revived: Outcome; expected: Outcome; shrinks: number }
type Classification = 'equivalent' | 'declared' | 'undeclared';

interface ResurrectionCertificate {
  pkg: string; issuedAt: string; runId: string;
  before: { version: string; vitals: number; cves: string[]; build: 'passing'|'failing'|'unknown'; outdatedDeps: number };
  after:  { version: string; vitals: number; cves: string[]; build: 'passing'|'failing'|'unknown'; outdatedDeps: number };
  cvesClosed: string[]; depsUpdated: string[];
  equivalence: {
    verdict: 'equivalent'; seed: number; totalRuns: number;
    equivalentInputs: number; declaredDivergences: number; undeclaredDivergences: 0;   // literal 0
    functionsTested: number; functionsSkipped: number;
    contract?: DivergenceContract; contractExample?: ContractExample;
  };
  publish: { target: 'npm'; status: 'available-after-approval' };   // constant; never an action
  pr?: { url: string; state: 'draft'|'open' }; fork?: { url: string };
  approved: boolean;
}
```
`Outcome` equality: values by deep-equal (NaN equals NaN, -0 differs from 0 is *not* flagged: documented), thrown errors by name+message, and `pollution` lists must match.

## Divergence contract (R11)
Module `core/exorcist/contract.ts`, pure, no I/O.
- `matchesPredicate(contract, args): boolean`. For `path-contains`, the path argument is normalized to segments: arrays use their elements stringified; strings are split on `.`, `[`, `]` and quotes (`'a.__proto__.b'`, `'a["__proto__"].b'`, `'a[__proto__]'`). True if any segment is in `segments`.
- `classify(contract | undefined, args, original, revived, expected): Classification`:
  1. input outside the class (or no contract): `equivalent` if `outcomeEquals(original, revived)`, else `undeclared` (outsideClass).
  2. input inside the class: `undeclared` (violatesExpected) unless `expected` exists, the revived outcome has no `pollution`, and `outcomeEquals(revived, expected)`; then `equivalent` if the original also equals revived, else `declared`.
     (Found by rehearsal on lodash.set: an unpatched or half-patched build equals the original exactly, so equality alone would certify a vulnerable build. The expected outcome is therefore computed for every in-class input.)
- `expected` outcome comes from a named reference in a registry (`references[contract.expected.reference](args, callOriginal)`). For `lodash.set` the reference is `set-stop-at-unsafe-key`: take the path prefix before the first unsafe segment, apply the *original* `set` with the sentinel key appended, then remove the sentinel. That reproduces the upstream fix (create intermediates, assign nothing, return the object) without trusting the revived code.
- Worker protocol: before each call the child snapshots `Object.getOwnPropertyNames(Object.prototype)` (and Array/Function prototypes), after the call computes `pollution` = added/changed keys, then deletes them. The original side being polluted therefore never corrupts later inputs.
- Counts: `equivalentInputs + declaredDivergences + undeclaredDivergences === totalRuns` (checked by assertion in the runner and by property test).
- Generators: `withContract(base, contract)` returns `fc.oneof({weight:3, arb: base}, {weight:1, arb: attack})`, where `attack` builds paths from the contract segments in string, bracket and array forms at random positions, mixed with benign segments. Runner records `inClassRuns` and refuses verdict `equivalent` when it is 0 (R11.6). One shrunk example is kept from `fc.check` on a separate property "find a declared divergence" so the certificate always has the blocked attack, shrunk to the smallest path.

## Undertaker policy
Only after `approval` exists in the run log: `gh repo fork --clone=false` under the approving user's account, push branch `lazarus/<pkg>-resurrection` to the fork, then a *draft* PR upstream if the upstream repo is not archived and is the package's own repo (not a monorepo that generates the package); otherwise stop at the fork and log why. Nothing calls `npm publish`; the certificate renders `publish: available-after-approval` as static text.

## Vitals scoring (pure, deterministic)
Start 100; subtract: months since last publish (max 35), months since last commit (max 15), deprecated (-20), archived (-10), CVE weighted by severity (max 25), majors-behind per dep (max 10), CI failing (-5). Clamp 0–100. Unavailable fields subtract 0 and are listed in `evidence` as "unknown". Cause = highest-weight contributor, `alive` if score ≥ 70.

## API routes
| Route | Method | Behavior |
|---|---|---|
| `/api/autopsy?q=` | GET | parse → autopsy → `AutopsyReport` JSON; 400 bad input, 404 not found, 200 with partial `Field` failures; `Cache-Control: s-maxage=3600` |
| `/api/runs/[pkg]` | GET | list run summaries from `runs/` |
| `/api/runs/[pkg]/[id]` | GET | validated `RunLog` |
| `/api/approve` | POST | demo-mode only; body `{pkg, runId, confirmedPkg}`; validates match; returns 200 without side effects in hosted env |

Errors use `{ error: { code, message } }` with codes `BAD_INPUT | NOT_FOUND | PRIVATE | RATE_LIMITED | UPSTREAM | INVALID_RUNLOG`.

## Exorcist details
1. Install Original into `.lazarus/work/<pkg>/original` (`npm i pkg@version --ignore-scripts`), Revived is the Surgeon's build dir.
2. Each side is loaded in a child process (separate module graphs) via a small JSON-RPC over stdio: `call(fnName, args)`. Arguments are serializable (fast-check `fc.jsonValue()` plus typed arbitraries from signature hints).
3. Harness runs `fc.assert(fc.asyncProperty(arb, async args => equal(await orig(args), await rev(args))), {seed, numRuns: 1000})` per function; divergence shrinks automatically.
4. Non-deterministic functions (detected by calling twice on the same input) are skipped with reason.

## Error handling
- All external calls go through `http.ts`: 8 s timeout, 1 retry on 5xx, backoff, typed errors, disk/memory cache (`.cache/`, TTL 1 h).
- Each autopsy source runs in `Promise.allSettled`; failure becomes `{ok:false, reason}`.
- RunLog is validated with zod on read; invalid logs render a diagnostic panel.
- Undertaker refuses to run if `approval` missing; certificate builder throws on non-`equivalent`.

## Security
- Hosted app never executes target code. Input is validated against strict regex; names are URL-encoded; no shell interpolation of user input.
- Local crew runs untrusted code only in the isolated working dir with `--ignore-scripts` for installs.
- Tokens only from env.

## Testing strategy
Property tests (fast-check): `parseInput` (round-trip/never throws), `computeVitals` (bounds 0..100, monotonic in staleness and CVEs), `outcomeEquals` (reflexive, symmetric), `buildCertificate` (rejects non-equivalent), RunLog schema (generated valid logs parse). Example tests for API clients with recorded fixtures.
