import { lockTarget } from './factory-branches';
import { activeClaim } from './factory-claim-records';
import {
  FACTORY_CONFIG_PATH,
  type FactoryConfig,
  factoryLabelNames,
} from './factory-config';
import type { FactoryDeps } from './factory-context';
import type { FactoryBranch, LabelSpec } from './factory-github';
import { done, failed, type Outcome } from './factory-outcome';
import { failingChecks, repairCandidates, repairRound } from './factory-pulls';
import {
  goalCandidates,
  isPaused,
  issueCandidates,
  type QueueView,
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
  const data = {
    worker: `${login}@${deps.host}`,
    trusted: deps.config.trusted.includes(login),
    canPush,
    labelsMissing: labels.missing,
    labelsCreated: labels.created,
    mergeQueue,
    worktreeRoot: deps.worktreeRoot,
    config: FACTORY_CONFIG_PATH,
    cli: deps.cli,
    next: deps.instructions.join,
  };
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
    labels.human,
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
  for (const entry of branches) {
    const target = lockTarget(entry.branch);
    if (target === undefined) continue;
    const record = activeClaim(
      await deps.gh.comments(target),
      deps.now(),
      entry.branch
    );
    claims.push({
      branch: entry.branch,
      target,
      worker: record?.claim.worker ?? null,
      expiresAt: record?.claim.expires_at ?? null,
      live: record !== undefined,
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
      failing: failingChecks(config, pull),
      pending: pull.checks
        .filter((check) => check.state === 'pending')
        .map((check) => check.name),
    }));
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
  const data = {
    paused,
    queue: {
      byLabel: countByLabel(config, view),
      eligibleIssues: issueCandidates(config, view).map(
        (issue) => issue.number
      ),
      repairs: repairCandidates(config, view).map(
        (candidate) => candidate.pull.number
      ),
      goals: goalCandidates(config, view).map((goal) => goal.number),
    },
    claims: await claimsOf(deps, branches),
    agentPulls: agentPulls(config, view),
  };
  return done(
    paused ? 'the factory is paused' : 'the factory is running',
    data
  );
}
