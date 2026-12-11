// @io-wall-ok timers network filesystem environment clock locale
import { appendFileSync, readFileSync } from 'node:fs';
import {
  type CanaryPolicy,
  canaryMessage,
  canaryRollbackMessage,
  compareCanaryToBaseline,
  DEFAULT_CANARY_POLICY,
  measureWindow,
} from '../src/canary.ts';
import { deploymentsOf, scheduledCrons } from '../src/cloudflare-wire.ts';
import {
  COMMIT_SHA,
  type CommitRelation,
  decidePromotion,
  type LiveRelease,
  liveRelease,
  parseCrons,
  parseRelation,
  promotionMessage,
  retryRead,
  rollbackMessage,
  sameCrons,
} from '../src/promotion.ts';
import { requireReleaseWorkflow } from '../src/release-context.ts';
import {
  type HealthPorts,
  PROMOTION_SMOKE_POLICY,
  RECOVERY_SMOKE_POLICY,
  smokeCheck,
} from '../src/release-health.ts';
import { fieldOf } from '../src/wire-shape.ts';
import {
  type CloudflareCall,
  cloudflare,
  healthy,
  productTargets,
  required,
} from './rollback.ts';
import { writeLine } from './stdout-line.ts';

const MESSAGE = 'workers/message';
const VERSION_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type PromotePorts = HealthPorts & {
  readonly call: CloudflareCall;
  readonly relation: (
    liveCommit: string,
    candidate: string
  ) => Promise<CommitRelation>;
  readonly log: (line: string) => void;
  readonly now?: () => number;
};

export type PromoteRequest = {
  readonly accountId: string;
  readonly workerName: string;
  readonly healthUrls: readonly string[];
  readonly versionId: string;
  readonly commit: string;
  readonly crons: readonly string[];
  readonly canary?: CanaryPolicy | false;
};

export type PromoteOutcome =
  | { readonly kind: 'promoted'; readonly from: string | undefined }
  | { readonly kind: 'skipped'; readonly reason: string };

function deploymentsPath(request: PromoteRequest): string {
  return `/accounts/${request.accountId}/workers/scripts/${request.workerName}/deployments`;
}

async function readLive(
  ports: PromotePorts,
  request: PromoteRequest
): Promise<LiveRelease> {
  return liveRelease(
    deploymentsOf(await ports.call('GET', deploymentsPath(request)))
  );
}

function schedulesPath(request: PromoteRequest): string {
  return `/accounts/${request.accountId}/workers/scripts/${request.workerName}/schedules`;
}

export async function syncSchedules(
  ports: PromotePorts,
  request: PromoteRequest
): Promise<boolean> {
  const live = scheduledCrons(await ports.call('GET', schedulesPath(request)));
  if (sameCrons(live, request.crons)) return false;
  await ports.call(
    'PUT',
    schedulesPath(request),
    request.crons.map((cron) => ({ cron }))
  );
  ports.log(`Cron schedules now ${request.crons.join(', ') || 'none'}.`);
  return true;
}

type TrafficAllocation = {
  readonly version_id: string;
  readonly percentage: number;
};

async function switchTraffic(
  ports: PromotePorts,
  request: PromoteRequest,
  target: {
    readonly versions: readonly TrafficAllocation[];
    readonly message: string;
    readonly force?: boolean;
  }
): Promise<void> {
  const path = `${deploymentsPath(request)}${target.force ? '?force=true' : ''}`;
  await ports.call('POST', path, {
    strategy: 'percentage',
    versions: target.versions,
    annotations: { [MESSAGE]: target.message },
  });
}

async function rollBack(
  ports: PromotePorts,
  request: PromoteRequest,
  previous: string,
  detail?: { readonly message: string; readonly reason: string }
): Promise<never> {
  await switchTraffic(ports, request, {
    versions: [{ version_id: previous, percentage: 100 }],
    message: detail?.message ?? rollbackMessage(request.commit),
    force: true,
  });
  const failed = await smokeCheck(
    ports,
    request.healthUrls,
    RECOVERY_SMOKE_POLICY
  );
  const verdict =
    failed.length === 0
      ? 'recovery health checks passed'
      : `rollback did not restore health: ${failed.join(', ')}`;
  const cause = detail?.reason ?? 'failed its smoke check';
  throw new Error(
    `version ${request.versionId} ${cause}; rolled back to ${previous}; ${verdict}`
  );
}

async function runCanaryStage(
  ports: PromotePorts,
  request: PromoteRequest,
  previousVersionId: string,
  policy: CanaryPolicy
): Promise<void> {
  const windowOptions = {
    intervalMs: policy.sampleIntervalMs,
    probeTimeoutMs: policy.probeTimeoutMs,
  };
  const baseline = await measureWindow(ports, request.healthUrls, {
    ...windowOptions,
    samples: policy.baselineSamples,
  });
  const candidatePct = Math.max(
    1,
    Math.min(99, Math.round(policy.canaryPercentage))
  );
  await switchTraffic(ports, request, {
    versions: [
      { version_id: previousVersionId, percentage: 100 - candidatePct },
      { version_id: request.versionId, percentage: candidatePct },
    ],
    message: canaryMessage(request.commit, candidatePct),
  });
  ports.log(
    `Version ${request.versionId} serving ${String(candidatePct)}% canary traffic; measuring health.`
  );
  const canary = await measureWindow(ports, request.healthUrls, {
    ...windowOptions,
    samples: policy.canarySamples,
  });
  const verdict = compareCanaryToBaseline(baseline, canary, policy);
  if (!verdict.ok) {
    return rollBack(ports, request, previousVersionId, {
      message: canaryRollbackMessage(request.commit, verdict.reason),
      reason: `failed canary (${verdict.reason})`,
    });
  }
  ports.log(verdict.summary);
}

async function maybeRunCanary(
  ports: PromotePorts,
  request: PromoteRequest,
  previousVersionId: string | undefined
): Promise<void> {
  if (previousVersionId === undefined || request.canary === false) return;
  await runCanaryStage(
    ports,
    request,
    previousVersionId,
    request.canary ?? DEFAULT_CANARY_POLICY
  );
}

async function switchToFullTraffic(
  ports: PromotePorts,
  request: PromoteRequest
): Promise<void> {
  const message = promotionMessage(request.commit);
  try {
    await switchTraffic(ports, request, {
      versions: [{ version_id: request.versionId, percentage: 100 }],
      message,
    });
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'TimeoutError')) {
      throw error;
    }
    const deployments = deploymentsOf(
      await ports.call('GET', deploymentsPath(request))
    );
    const latest = [...deployments].sort((a, b) =>
      b.created_on.localeCompare(a.created_on)
    )[0];
    if (
      latest?.annotations?.[MESSAGE] !== message ||
      latest.versions.length !== 1 ||
      latest.versions[0]?.version_id !== request.versionId ||
      latest.versions[0]?.percentage !== 100
    ) {
      throw error;
    }
  }
}

async function promoteToFull(
  ports: PromotePorts,
  request: PromoteRequest,
  previousVersionId: string | undefined
): Promise<PromoteOutcome> {
  await switchToFullTraffic(ports, request);
  ports.log(
    `Version ${request.versionId} has 100% of traffic; smoke-checking.`
  );
  const failed = await smokeCheck(
    ports,
    request.healthUrls,
    PROMOTION_SMOKE_POLICY
  );
  if (failed.length === 0) {
    await syncSchedules(ports, request);
    return { kind: 'promoted', from: previousVersionId };
  }
  if (previousVersionId === undefined) {
    throw new Error(
      `${failed.join(', ')} did not answer ok, and there is no earlier version to roll back to`
    );
  }
  return rollBack(ports, request, previousVersionId);
}

function validate(request: PromoteRequest): void {
  if (!VERSION_ID.test(request.versionId)) {
    throw new Error(`'${request.versionId}' is not a Worker version id`);
  }
  if (!COMMIT_SHA.test(request.commit)) {
    throw new Error(`'${request.commit}' is not a commit SHA`);
  }
}

function withReadRetries(ports: PromotePorts): PromotePorts {
  return {
    ...ports,
    call: (method, path, body) =>
      method === 'GET'
        ? retryRead(() => ports.call(method, path, body), ports.sleep)
        : ports.call(method, path, body),
    relation: (liveCommit, candidate) =>
      retryRead(() => ports.relation(liveCommit, candidate), ports.sleep),
  };
}

export async function promote(
  unguarded: PromotePorts,
  request: PromoteRequest
): Promise<PromoteOutcome> {
  validate(request);
  const ports = withReadRetries(unguarded);
  const live = await readLive(ports, request);
  if (live.versionId === request.versionId) {
    await syncSchedules(ports, request);
    return { kind: 'skipped', reason: 'already live' };
  }
  const relation =
    live.commit === undefined
      ? undefined
      : await ports.relation(live.commit, request.commit);
  const decision = decidePromotion(live.commit, relation);
  if (decision.kind === 'refuse') throw new Error(decision.reason);
  if (decision.kind === 'skip') {
    return { kind: 'skipped', reason: decision.reason };
  }
  const recheck = await readLive(ports, request);
  if (recheck.versionId !== live.versionId) {
    throw new Error(
      `production moved from ${live.versionId ?? 'none'} to ${recheck.versionId ?? 'none'} while promoting; not switching traffic`
    );
  }
  await maybeRunCanary(ports, request, live.versionId);
  return promoteToFull(ports, request, live.versionId);
}

async function githubRelation(
  liveCommit: string,
  candidate: string
): Promise<CommitRelation> {
  const repository = required('GITHUB_REPOSITORY');
  const response = await fetch(
    `https://api.github.com/repos/${repository}/compare/${liveCommit}...${candidate}`,
    {
      headers: {
        authorization: `Bearer ${required('GITHUB_TOKEN')}`,
        accept: 'application/vnd.github+json',
      },
      signal: AbortSignal.timeout(5_000),
    }
  );
  if (!response.ok) {
    throw new Error(`GitHub compare answered ${String(response.status)}`);
  }
  const body: unknown = await response.json();
  return parseRelation(fieldOf(body, 'status'));
}

function summarize(
  workerName: string,
  request: PromoteRequest,
  outcome: PromoteOutcome
): string {
  if (outcome.kind === 'skipped') {
    return `Promotion of ${request.commit} skipped on ${workerName}: ${outcome.reason}; production keeps the newer or same release.`;
  }
  return `Promoted ${request.commit} on ${workerName}: version ${request.versionId} (previous ${outcome.from ?? 'none'}).`;
}

async function main(): Promise<void> {
  requireReleaseWorkflow(process.env);
  const envFile = new URL(
    '../../infra-shared-ts/tofu/envs/prd.tfvars.json',
    import.meta.url
  );
  const { workerName, healthUrls } = productTargets(
    readFileSync(envFile, 'utf8'),
    required('PRODUCT_IDENTITY_JSON')
  );
  const request: PromoteRequest = {
    accountId: required('CLOUDFLARE_ACCOUNT_ID'),
    workerName,
    healthUrls,
    versionId: required('VERSION_ID'),
    commit: required('COMMIT_SHA'),
    crons: parseCrons(
      readFileSync(
        new URL('../../../apps/product-ts/wrangler.toml', import.meta.url),
        'utf8'
      )
    ),
  };
  const outcome = await promote(
    {
      call: cloudflare(required('CLOUDFLARE_API_TOKEN')),
      relation: githubRelation,
      probe: healthy,
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      log: (line) => writeLine(line),
      now: () => Date.now(),
    },
    request
  );
  const line = summarize(workerName, request, outcome);
  writeLine(line);
  const summary = process.env['GITHUB_STEP_SUMMARY'];
  if (summary) appendFileSync(summary, `### Release promotion\n\n${line}\n`);
}

if (import.meta.main) {
  await main();
}
