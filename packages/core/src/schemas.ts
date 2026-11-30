import { z } from 'zod';

export const fieldSchema = <T extends z.ZodType>(inner: T) =>
  z.union([
    z.object({ ok: z.literal(true), value: inner }),
    z.object({ ok: z.literal(false), reason: z.string() }),
  ]);

export const severitySchema = z.enum(['LOW', 'MODERATE', 'HIGH', 'CRITICAL', 'UNKNOWN']);
export const causeSchema = z.enum([
  'abandoned',
  'deprecated',
  'vulnerable',
  'build-broken',
  'stale-deps',
  'alive',
]);

export const cveSchema = z.object({
  id: z.string(),
  severity: severitySchema,
  summary: z.string(),
  fixedIn: z.string().optional(),
});

export const dependencySchema = z.object({
  name: z.string(),
  declared: z.string(),
  latest: z.string(),
  majorsBehind: z.number().int().min(0),
});

export const autopsyReportSchema = z.object({
  pkg: z.string(),
  repo: z.object({ owner: z.string(), name: z.string() }).optional(),
  generatedAt: z.string(),
  lastCommit: fieldSchema(z.string()),
  lastPublish: fieldSchema(z.string()),
  latestVersion: fieldSchema(z.string()),
  deprecated: fieldSchema(z.boolean()),
  archived: fieldSchema(z.boolean()),
  ciStatus: fieldSchema(z.enum(['passing', 'failing', 'none'])),
  weeklyDownloads: fieldSchema(z.number().int().min(0)),
  dependencies: fieldSchema(z.array(dependencySchema)),
  cves: fieldSchema(z.array(cveSchema)),
  vitals: z.object({
    score: z.number().min(0).max(100),
    breakdown: z.record(z.string(), z.number()),
  }),
  causeOfDeath: causeSchema,
  evidence: z.array(z.string()),
});

export const botSchema = z.enum(['coroner', 'medium', 'surgeon', 'exorcist', 'undertaker']);

export const runEventSchema = z.object({
  ts: z.string(),
  bot: botSchema,
  action: z.string(),
  status: z.enum(['started', 'ok', 'failed', 'skipped', 'awaiting-approval']),
  summary: z.string(),
  /** Who executed the step: `crew` = a Kiro Crew bot, `kiro-agent` = a custom agent run directly with kiro-cli, `ide-chat` = the Kiro IDE chat session acting in that bot's role, `tool` = deterministic LAZARUS code. */
  via: z.enum(['crew', 'kiro-agent', 'ide-chat', 'tool']).optional(),
  artifacts: z
    .array(
      z.object({
        kind: z.enum(['spec', 'diff', 'test', 'report', 'pr']),
        path: z.string().optional(),
        url: z.string().optional(),
      }),
    )
    .optional(),
});

const pollutionSchema = z.array(z.string()).optional();
export const outcomeSchema = z.union([
  // argsAfter: the call arguments after the call returned (captures mutation of inputs).
  z.object({ kind: z.literal('value'), value: z.unknown(), argsAfter: z.unknown().optional(), pollution: pollutionSchema }),
  z.object({ kind: z.literal('throw'), name: z.string(), message: z.string(), argsAfter: z.unknown().optional(), pollution: pollutionSchema }),
]);

export const divergenceContractSchema = z.object({
  id: z.string().min(1),
  description: z.string(),
  fn: z.string().min(1),
  predicate: z.object({
    kind: z.literal('path-contains'),
    arg: z.number().int().min(0),
    segments: z.array(z.string()).min(1),
  }),
  expected: z.object({
    reference: z.string().min(1),
    invariants: z.array(z.literal('no-prototype-pollution')),
    description: z.string(),
  }),
});

export const contractExampleSchema = z.object({
  input: z.unknown(),
  original: outcomeSchema,
  revived: outcomeSchema,
  expected: outcomeSchema,
  shrinks: z.number().int().min(0),
});

export const countsSchema = z.object({
  equivalentInputs: z.number().int().min(0),
  declaredDivergences: z.number().int().min(0),
  undeclaredDivergences: z.number().int().min(0),
});

export const exorcismResultSchema = z
  .object({
    seed: z.number().int(),
    verdict: z.enum(['equivalent', 'diverged', 'inconclusive']),
    totalRuns: z.number().int().min(0),
    counts: countsSchema,
    undeclaredBreakdown: z.object({ outsideClass: z.number().int().min(0), violatesExpected: z.number().int().min(0) }).optional(),
    contract: divergenceContractSchema.optional(),
    contractExample: contractExampleSchema.optional(),
    functions: z.array(
      countsSchema.extend({
        name: z.string(),
        status: z.enum(['pass', 'fail', 'skipped']),
        numRuns: z.number().int().min(0),
        skipReason: z.string().optional(),
        counterexample: z
          .object({ input: z.unknown(), original: outcomeSchema, revived: outcomeSchema, shrinks: z.number().int().min(0) })
          .optional(),
      }),
    ),
  })
  .refine((r) => r.counts.equivalentInputs + r.counts.declaredDivergences + r.counts.undeclaredDivergences === r.totalRuns, {
    message: 'counts must sum to totalRuns',
  });

export const runLogSchema = z.object({
  schema: z.literal(1),
  id: z.string(),
  pkg: z.string(),
  originalVersion: z.string(),
  revivedVersion: z.string(),
  startedAt: z.string(),
  events: z.array(runEventSchema),
  autopsy: autopsyReportSchema,
  exorcism: exorcismResultSchema.optional(),
  approval: z.object({ by: z.string(), at: z.string(), confirmedPkg: z.string() }).optional(),
});

const buildStatus = z.enum(['passing', 'failing', 'unknown']);
const certSide = z.object({
  version: z.string(),
  vitals: z.number().min(0).max(100),
  cves: z.array(z.string()),
  build: buildStatus,
  outdatedDeps: z.number().int().min(0),
});

export const certificateSchema = z.object({
  pkg: z.string(),
  issuedAt: z.string(),
  runId: z.string(),
  before: certSide,
  after: certSide,
  cvesClosed: z.array(z.string()),
  depsUpdated: z.array(z.string()),
  equivalence: z.object({
    verdict: z.literal('equivalent'),
    seed: z.number().int(),
    totalRuns: z.number().int().min(0),
    equivalentInputs: z.number().int().min(0),
    declaredDivergences: z.number().int().min(0),
    undeclaredDivergences: z.literal(0),
    functionsTested: z.number().int().min(0),
    functionsSkipped: z.number().int().min(0),
    contract: divergenceContractSchema.optional(),
    contractExample: contractExampleSchema.optional(),
  }),
  /** Who wrote the change that closes the contract's CVE. Required whenever a divergence contract exists. */
  patch: z
    .object({
      author: z.literal('lazarus'),
      upstreamRelease: z.literal(false),
      cve: z.string(),
      statement: z.string().min(20),
    })
    .optional(),
  /** Real CI evidence from the fork (replaces the local-only build claim once present). */
  ci: z
    .object({
      provider: z.literal('github-actions'),
      conclusion: z.enum(['success', 'failure', 'cancelled', 'timed_out', 'other']),
      url: z.string().url(),
      sha: z.string(),
      jobs: z.array(z.object({ name: z.string(), conclusion: z.string() })),
    })
    .optional(),
  toolchain: z
    .object({
      auditBefore: z.object({ total: z.number().int().min(0), critical: z.number().int().min(0), high: z.number().int().min(0) }),
      auditAfter: z.object({ total: z.number().int().min(0), critical: z.number().int().min(0), high: z.number().int().min(0) }),
      notes: z.array(z.string()),
    })
    .optional(),
  publish: z.object({ target: z.literal('npm'), status: z.literal('available-after-approval') }),
  pr: z.object({ url: z.string(), state: z.enum(['draft', 'open']) }).optional(),
  fork: z.object({ url: z.string() }).optional(),
  approved: z.boolean(),
});

export type Field<T> = { ok: true; value: T } | { ok: false; reason: string };
export type Severity = z.infer<typeof severitySchema>;
export type CauseOfDeath = z.infer<typeof causeSchema>;
export type Cve = z.infer<typeof cveSchema>;
export type Dependency = z.infer<typeof dependencySchema>;
export type AutopsyReport = z.infer<typeof autopsyReportSchema>;
export type Bot = z.infer<typeof botSchema>;
export type RunEvent = z.infer<typeof runEventSchema>;
export type Outcome = z.infer<typeof outcomeSchema>;
export type DivergenceContract = z.infer<typeof divergenceContractSchema>;
export type ContractExample = z.infer<typeof contractExampleSchema>;
export type Classification = 'equivalent' | 'declared' | 'undeclared';
export type ExorcismResult = z.infer<typeof exorcismResultSchema>;
export type RunLog = z.infer<typeof runLogSchema>;
export type ResurrectionCertificate = z.infer<typeof certificateSchema>;
