import type { FactoryConfig } from './factory-config';
import type { FactoryPull } from './factory-github';
import type { QueueView } from './factory-queue';

export function repairRound(config: FactoryConfig, pull: FactoryPull): number {
  const prefix = config.labels.repairPrefix;
  const rounds = pull.labels
    .filter((label) => label.startsWith(prefix))
    .map((label) => Number(label.slice(prefix.length)))
    .filter((round) => Number.isSafeInteger(round) && round > 0);
  return rounds.length === 0 ? 0 : Math.max(...rounds);
}

export function failingChecks(
  config: FactoryConfig,
  pull: FactoryPull
): readonly string[] {
  return pull.checks
    .filter(
      (check) =>
        check.state === 'fail' && config.requiredChecks.includes(check.name)
    )
    .map((check) => check.name);
}

function hasPendingRequiredCheck(
  config: FactoryConfig,
  pull: FactoryPull
): boolean {
  return pull.checks.some(
    (check) =>
      check.state === 'pending' && config.requiredChecks.includes(check.name)
  );
}

function needsRepair(config: FactoryConfig, pull: FactoryPull): boolean {
  return (
    pull.mergeState === 'DIRTY' ||
    (!hasPendingRequiredCheck(config, pull) &&
      failingChecks(config, pull).length > 0)
  );
}

function repairablePull(config: FactoryConfig, pull: FactoryPull): boolean {
  return (
    pull.open &&
    !pull.isDraft &&
    pull.labels.includes(config.labels.agent) &&
    !pull.labels.some((label) => config.excludeLabels.includes(label)) &&
    needsRepair(config, pull)
  );
}

function locked(view: QueueView, pull: FactoryPull): boolean {
  const prefix = `factory-lock/pr-${String(pull.number)}-`;
  return view.branches.some((entry) => entry.branch.startsWith(prefix));
}

export type RepairCandidate = {
  readonly pull: FactoryPull;
  readonly round: number;
};

export function repairCandidates(
  config: FactoryConfig,
  view: QueueView
): readonly RepairCandidate[] {
  return view.pulls
    .filter((pull) => repairablePull(config, pull) && !locked(view, pull))
    .map((pull) => ({ pull, round: repairRound(config, pull) + 1 }))
    .filter((candidate) => candidate.round <= config.maxRepairRounds)
    .toSorted((a, b) => a.pull.number - b.pull.number);
}

export function exhaustedPulls(
  config: FactoryConfig,
  view: QueueView
): readonly FactoryPull[] {
  return view.pulls.filter(
    (pull) =>
      repairablePull(config, pull) &&
      !locked(view, pull) &&
      repairRound(config, pull) >= config.maxRepairRounds
  );
}

export function behindPulls(
  config: FactoryConfig,
  pulls: readonly FactoryPull[]
): readonly FactoryPull[] {
  return pulls.filter(
    (pull) =>
      pull.open &&
      pull.autoMerge &&
      pull.mergeState === 'BEHIND' &&
      pull.labels.includes(config.labels.agent)
  );
}
