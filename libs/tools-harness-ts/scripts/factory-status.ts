import { lockTarget } from './factory-branches';
import { activeClaim, lapsedClaims } from './factory-claim-records';
import {
  FACTORY_CONFIG_PATH,
  type FactoryConfig,
  factoryLabelNames,
} from './factory-config';
import {
  type FactoryDeps,
  goalThreadTitle,
  issueThreadTitle,
  repairThreadTitle,
} from './factory-context';
import type { FactoryBranch, LabelSpec } from './factory-github';
import { done, failed, type Outcome } from './factory-outcome';
import { parseProvenance, platformGuardError } from './factory-provenance';
import { failingChecks, repairCandidates, repairRound } from './factory-pulls';
import {
  goalCandidates,
  isPaused,
  issueCandidates,
  type QueueView,
  quotaBudgetKey,
} from './factory-queue';

const LABEL_COLORS: Readonly<Record<string, string>> = {
  goal: '1d76db',
  ready: '0e8a16',
  triage: 'd4c5f9',
  claimed: 'fbca04',
  agent: '5319e7',
  human: 'b60205',
  paused: 'b60205',
  allowGovernance: 'fbca04',
  planned: 'c5def5',
  ciFailure: 'b60205',
};

export function labelSpecs(config: FactoryConfig): readonly LabelSpec[] {
  const { repairPrefix, ...named } = config.labels;
  const specs = Object.entries(named).map(([key, name]) => ({
    name,
    color: LABEL_COLORS[key] ?? 'ededed',
    description: `Software factory: ${key}`,
  }));
  const repairs = factoryLabelNames(config)
    .filter((name) => name.startsWith(repairPrefix))
    .map((name) => ({
      name,
      color: 'f9d0c4',
      description: 'Software factory: repair round',
    }));
  return [...specs, ...repairs];
}

async function ensureLabels(deps: FactoryDeps) {
  const existing = new Set(await deps.gh.labels());
  const missing = labelSpecs(deps.config).filter(
    (spec) => !existing.has(spec.name)
  );
  if (!deps.config.createLabels)
    return { missing: missing.map((spec) => spec.name), created: [] };
  for (const spec of missing) await deps.gh.createLabel(spec);
  return { missing: [], created: missing.map((spec) => spec.name) };
}

export async function init(deps: FactoryDeps): Promise<Outcome> {
  const login = await deps.gh.viewer();
  const canPush = await deps.gh.canPush();
  const labels = await ensureLabels(deps);
  const mergeQueue = await deps.gh.mergeQueueEnabled(deps.config.baseBranch);
  const guardError = platformGuardError(
    deps.config,
    deps.provenance,
    deps.meteredEnvKeys
  );
  const data = {
    worker: `${login}@${deps.provenance.platform}`,
    trusted: deps.config.trusted.includes(login),
    canPush,
    labelsMissing: labels.missing,
    labelsCreated: labels.created,
    mergeQueue,
    worktreeRoot: deps.worktreeRoot,
    config: FACTORY_CONFIG_PATH,
    cli: deps.cli,
    provenance: deps.provenance,
    meteredEnvKeys: deps.meteredEnvKeys,
    platformAllowed:
      deps.config.platforms[deps.provenance.platform]?.allowed ?? true,
    scopedIdentitiesConfigured: {
      worker: deps.config.roles.worker.length > 0,
      planner: deps.config.roles.planner.length > 0,
      reviewer: deps.config.roles.reviewer.length > 0,
    },
    next: deps.instructions.join,
  };
  if (guardError !== undefined) return failed(guardError, data);
  if (!canPush) return failed(`${login} cannot push to this repository`, data);
  if (labels.missing.length > 0)
    return failed(
      `labels are missing (${labels.missing.join(', ')}); they are managed outside the CLI, so apply that configuration first`,
      data
    );
  return done(`ready to work as ${data.worker}`, data);
}

function countByLabel(
  config: FactoryConfig,
  view: QueueView
): Readonly<Record<string, number>> {
  const { labels } = config;
  const names = [
    labels.ready,
    labels.goal,
    labels.triage,
    labels.ciFailure,
    labels.claimed,
  ];
  return Object.fromEntries(
    names.map((name) => [
      name,
      view.issues.filter((issue) => issue.labels.includes(name)).length,
    ])
  );
}

async function claimsOf(deps: FactoryDeps, branches: readonly FactoryBranch[]) {
  const claims = [];
  const now = deps.now();
  for (const entry of branches) {
    const target = lockTarget(entry.branch);
    if (target === undefined) continue;
    const comments = await deps.gh.comments(target);
    const record = activeClaim(comments, now, entry.branch);
    const expired =
      record === undefined &&
      lapsedClaims(comments, now, entry.branch).length > 0;
    claims.push({
      branch: entry.branch,
      target,
      worker: record?.claim.worker ?? null,
      platform: record?.claim.platform ?? null,
      cli: record?.claim.cli ?? null,
      model: record?.claim.model ?? null,
      vendor: record?.claim.vendor ?? null,
      expiresAt: record?.claim.expires_at ?? null,
      live: record !== undefined,
      expired,
    });
  }
  return claims;
}

function agentPulls(config: FactoryConfig, view: QueueView) {
  return view.pulls
    .filter((pull) => pull.labels.includes(config.labels.agent))
    .map((pull) => ({
      number: pull.number,
      title: pull.title,
      mergeState: pull.mergeState,
      autoMerge: pull.autoMerge,
      repairRound: repairRound(config, pull),
      provenance: parseProvenance(pull.body),
      failing: failingChecks(config, pull),
      pending: pull.checks
        .filter((check) => check.state === 'pending')
        .map((check) => check.name),
    }));
}

function queueHealth(
  deps: FactoryDeps,
  eligibleCreatedAt: readonly string[],
  liveClaims: number,
  paused: boolean
) {
  const { config } = deps;
  const oldestEligibleAt = [...eligibleCreatedAt].sort()[0] ?? null;
  if (paused)
    return {
      stalled: false,
      idleAlertMinutes: config.idleAlertMinutes,
      oldestEligibleAt,
      waitMinutes: 0,
      reason: 'factory is paused',
    };
  if (liveClaims > 0)
    return {
      stalled: false,
      idleAlertMinutes: config.idleAlertMinutes,
      oldestEligibleAt,
      waitMinutes: 0,
      reason: 'work is actively claimed',
    };
  if (oldestEligibleAt === null)
    return {
      stalled: false,
      idleAlertMinutes: config.idleAlertMinutes,
      oldestEligibleAt: null,
      waitMinutes: 0,
      reason: 'queue is empty',
    };
  const waitMinutes = Math.max(
    0,
    Math.floor((deps.now().getTime() - Date.parse(oldestEligibleAt)) / 60_000)
  );
  const stalled = waitMinutes >= config.idleAlertMinutes;
  return {
    stalled,
    idleAlertMinutes: config.idleAlertMinutes,
    oldestEligibleAt,
    waitMinutes,
    reason: stalled
      ? `no active claims while eligible work waited ${String(waitMinutes)}m (threshold ${String(config.idleAlertMinutes)}m)`
      : 'within idle threshold',
  };
}

function activeClaimsByBudget(
  config: FactoryConfig,
  claims: readonly {
    readonly live: boolean;
    readonly cli: string | null;
    readonly model: string | null;
    readonly vendor: string | null;
  }[]
): Readonly<Record<string, number>> {
  const counts: Record<string, number> = Object.fromEntries(
    Object.keys(config.quotaBudgets).map((key) => [key, 0])
  );
  for (const entry of claims) {
    if (!entry.live) continue;
    const key = quotaBudgetKey({
      cli: entry.cli ?? 'unknown',
      model: entry.model ?? 'unknown',
      vendor: entry.vendor ?? 'unknown',
    });
    if (key !== undefined) counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

function nextCandidates(config: FactoryConfig, view: QueueView) {
  const repairs = repairCandidates(config, view).map((candidate) => ({
    kind: 'repair' as const,
    number: candidate.pull.number,
    repairRound: candidate.round,
    threadTitle: repairThreadTitle(
      candidate.pull.number,
      candidate.round,
      config.maxRepairRounds,
      candidate.pull.title
    ),
  }));
  const issues = issueCandidates(config, view).map((issue) => ({
    kind: 'issue' as const,
    number: issue.number,
    threadTitle: issueThreadTitle(issue.number, issue.title),
  }));
  const goals = goalCandidates(config, view).map((goal) => ({
    kind: 'goal' as const,
    number: goal.number,
    threadTitle: goalThreadTitle(goal.number, goal.title),
  }));
  return [...repairs, ...issues, ...goals];
}

function capacitySummary(
  config: FactoryConfig,
  state: {
    readonly liveClaims: number;
    readonly budgetCounts: Readonly<Record<string, number>>;
    readonly candidateCount: number;
    readonly paused: boolean;
  }
) {
  const maxActiveClaims = config.maxActiveClaims ?? null;
  const availableSlots = state.paused
    ? 0
    : maxActiveClaims === null
      ? state.candidateCount
      : Math.max(0, maxActiveClaims - state.liveClaims);
  const availableBudgets = Object.entries(config.quotaBudgets)
    .filter(
      ([key, budget]) => (state.budgetCounts[key] ?? 0) < budget.maxActiveClaims
    )
    .map(([key]) => key);
  return {
    activeClaims: state.liveClaims,
    maxActiveClaims,
    availableSlots,
    readyToDispatch:
      !state.paused && availableSlots > 0 && state.candidateCount > 0,
    availableBudgets,
  };
}

export async function status(deps: FactoryDeps): Promise<Outcome> {
  const [issues, pulls, branches] = await Promise.all([
    deps.gh.openIssues(),
    deps.gh.openPulls(),
    deps.gh.branches('factory'),
  ]);
  const view: QueueView = { issues, pulls, branches };
  const { config } = deps;
  const paused = isPaused(config, issues);
  const eligibleIssueItems = issueCandidates(config, view);
  const eligibleGoalItems = goalCandidates(config, view);
  const claims = await claimsOf(deps, branches);
  const liveClaims = claims.filter((entry) => entry.live).length;
  const budgetCounts = activeClaimsByBudget(config, claims);
  const candidates = nextCandidates(config, view);
  const health = queueHealth(
    deps,
    [...eligibleIssueItems, ...eligibleGoalItems].map((item) => item.createdAt),
    liveClaims,
    paused
  );
  const data = {
    paused,
    health,
    capacity: capacitySummary(config, {
      liveClaims,
      budgetCounts,
      candidateCount: candidates.length,
      paused,
    }),
    hasExpiredClaims: claims.some((entry) => entry.expired),
    queue: {
      byLabel: countByLabel(config, view),
      eligibleIssues: eligibleIssueItems.map((issue) => issue.number),
      repairs: repairCandidates(config, view).map(
        (candidate) => candidate.pull.number
      ),
      goals: eligibleGoalItems.map((goal) => goal.number),
    },
    nextCandidates: candidates,
    claims,
    activeClaimsByBudget: budgetCounts,
    agentPulls: agentPulls(config, view),
    platforms: config.platforms,
    rolesConfigured: {
      worker: config.roles.worker.length > 0,
      planner: config.roles.planner.length > 0,
      reviewer: config.roles.reviewer.length > 0,
    },
    reviewersConfigured: config.reviewers.length > 0,
    quotaBudgets: config.quotaBudgets,
    operatorActions: config.operatorActions,
  };
  return done(
    paused ? 'the factory is paused' : 'the factory is running',
    data
  );
}
