import { LazarusError } from '../errors';
import { certificateSchema, type ResurrectionCertificate, type RunLog } from '../schemas';

export interface CertifyInput {
  now?: Date;
  /** Vitals projected for the revived package (the registry cannot change until a maintainer publishes). */
  afterVitals: number;
  afterVersion?: string;
  /** CVE ids still present after revival. Everything else in `before` counts as closed. */
  afterCves?: string[];
  depsUpdated?: string[];
  outdatedDepsAfter?: number;
  build: { before: 'passing' | 'failing' | 'unknown'; after: 'passing' | 'failing' | 'unknown' };
  toolchain?: ResurrectionCertificate['toolchain'];
  ci?: ResurrectionCertificate['ci'];
  /** Mandatory when the run declared a divergence contract (the fix is ours, not an upstream release). */
  patch?: ResurrectionCertificate['patch'];
  pr?: ResurrectionCertificate['pr'];
  fork?: ResurrectionCertificate['fork'];
}

/**
 * Pure. Refuses to issue anything unless the exorcism verdict is `equivalent` with zero undeclared divergences,
 * so a certificate can never exist for code that was not proven.
 */
export function buildCertificate(log: RunLog, input: CertifyInput): ResurrectionCertificate {
  const ex = log.exorcism;
  if (!ex) throw new LazarusError('BAD_INPUT', 'Cannot certify: the run has no exorcism result');
  if (ex.verdict !== 'equivalent') throw new LazarusError('BAD_INPUT', `Cannot certify: exorcism verdict is "${ex.verdict}"`);
  if (ex.counts.undeclaredDivergences !== 0) throw new LazarusError('BAD_INPUT', `Cannot certify: ${ex.counts.undeclaredDivergences} undeclared divergences`);

  if (ex.contract && !input.patch)
    throw new LazarusError('BAD_INPUT', `Cannot certify: the run declares a divergence contract (${ex.contract.id}) so the certificate must state who wrote the patch`);
  if (ex.contract && input.patch && input.patch.cve !== ex.contract.id)
    throw new LazarusError('BAD_INPUT', `Cannot certify: patch cites ${input.patch.cve} but the contract is ${ex.contract.id}`);

  if (ex.contract && ex.counts.declaredDivergences === 0)
    throw new LazarusError('BAD_INPUT', `Cannot certify: contract ${ex.contract.id} is declared but no blocked attack was observed, so the advisory is not shown to be closed`);

  const beforeCves = log.autopsy.cves.ok ? log.autopsy.cves.value.map((c) => c.id) : [];
  const afterCves = input.afterCves ?? [];
  const outdatedBefore = log.autopsy.dependencies.ok ? log.autopsy.dependencies.value.filter((d) => d.majorsBehind > 0).length : 0;

  const cert: ResurrectionCertificate = {
    pkg: log.pkg,
    issuedAt: (input.now ?? new Date()).toISOString(),
    runId: log.id,
    before: { version: log.originalVersion, vitals: log.autopsy.vitals.score, cves: beforeCves, build: input.build.before, outdatedDeps: outdatedBefore },
    after: { version: input.afterVersion ?? log.revivedVersion, vitals: Math.max(0, Math.min(100, Math.round(input.afterVitals))), cves: afterCves, build: input.build.after, outdatedDeps: input.outdatedDepsAfter ?? 0 },
    cvesClosed: beforeCves.filter((id) => !afterCves.includes(id)),
    depsUpdated: input.depsUpdated ?? [],
    equivalence: {
      verdict: 'equivalent',
      seed: ex.seed,
      totalRuns: ex.totalRuns,
      equivalentInputs: ex.counts.equivalentInputs,
      declaredDivergences: ex.counts.declaredDivergences,
      undeclaredDivergences: 0,
      functionsTested: ex.functions.filter((f) => f.status !== 'skipped').length,
      functionsSkipped: ex.functions.filter((f) => f.status === 'skipped').length,
      ...(ex.contract ? { contract: ex.contract } : {}),
      ...(ex.contractExample ? { contractExample: ex.contractExample } : {}),
    },
    ...(input.toolchain ? { toolchain: input.toolchain } : {}),
    ...(input.ci ? { ci: input.ci } : {}),
    ...(input.patch ? { patch: input.patch } : {}),
    publish: { target: 'npm', status: 'available-after-approval' },
    ...(input.pr ? { pr: input.pr } : {}),
    ...(input.fork ? { fork: input.fork } : {}),
    approved: !!log.approval,
  };
  return certificateSchema.parse(cert);
}
