import { goalLockBranch, issueBranch } from './factory-branches';
import type { FactoryConfig } from './factory-config';
import type {
  FactoryBranch,
  FactoryIssue,
  FactoryPull,
} from './factory-github';
import { inferVendor, type WorkerProvenance } from './factory-provenance';

const BUDGET_KEY_BY_VENDOR: Readonly<Record<string, string>> = {
  anthropic: 'claude',
  openai: 'codex',
  google: 'gemini',
};

export function quotaBudgetKey(
  provenance: Pick<WorkerProvenance, 'cli' | 'model' | 'vendor'>
): string | undefined {
  const vendor = inferVendor(
    provenance.cli,
    provenance.model,
    provenance.vendor
  );
  if (vendor === 'unknown') return undefined;
  return BUDGET_KEY_BY_VENDOR[vendor] ?? vendor;
}

export function isPaused(
  config: FactoryConfig,
  issues: readonly FactoryIssue[]
): boolean {
  return issues.some(
    (issue) => issue.open && issue.labels.includes(config.labels.paused)
  );
}

function referencesIssue(pull: FactoryPull, number: number): boolean {
  if (pull.headRef === issueBranch(number)) return true;
  return new RegExp(`#${String(number)}(?!\\d)`).test(
    `${pull.title}\n${pull.body}`
  );
}

function blockersOf(body: string): readonly number[] {
  return [...body.matchAll(/Blocked by #(\d+)/gi)].map((match) =>
    Number(match[1])
  );
}

export function compareText(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function readyForWorker(config: FactoryConfig, issue: FactoryIssue): boolean {
  return (
    issue.labels.includes(config.labels.ready) ||
    issue.labels.includes(config.labels.ciFailure) ||
    issue.labels.includes(config.labels.bugReport)
  );
}

function eligibleIssue(config: FactoryConfig, issue: FactoryIssue): boolean {
  return (
    issue.open &&
    config.trusted.includes(issue.author) &&
    !issue.labels.some((label) => config.excludeLabels.includes(label))
  );
}

function priorityRank(config: FactoryConfig, issue: FactoryIssue): number {
  const ranks = config.priorityLabels
    .map((label, index) => (issue.labels.includes(label) ? index : -1))
    .filter((rank) => rank >= 0);
  return ranks.length === 0 ? config.priorityLabels.length : Math.min(...ranks);
}

function byPriority(
  config: FactoryConfig
): (a: FactoryIssue, b: FactoryIssue) => number {
  return (a, b) =>
    priorityRank(config, a) - priorityRank(config, b) ||
    compareText(a.createdAt, b.createdAt) ||
    a.number - b.number;
}

export type QueueView = {
  readonly issues: readonly FactoryIssue[];
  readonly pulls: readonly FactoryPull[];
  readonly branches: readonly FactoryBranch[];
};

export function issueCandidates(
  config: FactoryConfig,
  view: QueueView
): readonly FactoryIssue[] {
  const open = new Set(view.issues.map((issue) => issue.number));
  const taken = new Set(view.branches.map((entry) => entry.branch));
  return view.issues
    .filter((issue) => readyForWorker(config, issue))
    .filter((issue) => eligibleIssue(config, issue))
    .filter((issue) => !taken.has(issueBranch(issue.number)))
    .filter(
      (issue) => !view.pulls.some((pull) => referencesIssue(pull, issue.number))
    )
    .filter((issue) => !blockersOf(issue.body).some((m) => open.has(m)))
    .toSorted(byPriority(config));
}

export function goalCandidates(
  config: FactoryConfig,
  view: QueueView
): readonly FactoryIssue[] {
  const taken = new Set(view.branches.map((entry) => entry.branch));
  return view.issues
    .filter((issue) => issue.labels.includes(config.labels.goal))
    .filter((issue) => eligibleIssue(config, issue))
    .filter((issue) => !taken.has(goalLockBranch(issue.number)))
    .toSorted(
      (a, b) => compareText(a.createdAt, b.createdAt) || a.number - b.number
    );
}
