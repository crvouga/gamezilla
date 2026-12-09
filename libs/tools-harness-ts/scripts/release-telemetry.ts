#!/usr/bin/env bun
// @io-wall-ok process

import { execFileSync } from 'node:child_process';

export type CommitRecord = {
  readonly sha: string;
  readonly subject: string;
};

export type DeployRunRecord = {
  readonly kind: 'release' | 'rollback';
  readonly conclusion: 'success' | 'failure' | 'cancelled';
  readonly canaryFailed?: boolean;
};

export type ReleaseTelemetryThresholds = {
  readonly maxRevertRate: number;
  readonly maxRollbackRate: number;
  readonly minSampleSize: number;
};

export type CommitHistorySummary = {
  readonly totalCommits: number;
  readonly revertCount: number;
  readonly revertRate: number;
  readonly revertShas: readonly string[];
};

export type DeployRunsSummary = {
  readonly releaseCount: number;
  readonly releaseFailures: number;
  readonly rollbackCount: number;
  readonly canaryFailures: number;
  readonly rollbackRate: number;
};

export type ReleaseTelemetryEvaluation = {
  readonly ok: boolean;
  readonly breaches: readonly string[];
  readonly warnings: readonly string[];
};

export const DEFAULT_RELEASE_THRESHOLDS: ReleaseTelemetryThresholds = {
  maxRevertRate: 0.1,
  maxRollbackRate: 0.15,
  minSampleSize: 5,
};

const REVERT_SUBJECT_PATTERN = /^revert(?:\s+["'(]|\s*:|\s+)/i;

export function isRevertCommitSubject(subject: string): boolean {
  return REVERT_SUBJECT_PATTERN.test(subject.trim());
}

export function summarizeCommitHistory(
  commits: readonly CommitRecord[]
): CommitHistorySummary {
  const revertShas = commits
    .filter((commit) => isRevertCommitSubject(commit.subject))
    .map((commit) => commit.sha);
  const totalCommits = commits.length;
  const revertCount = revertShas.length;
  return {
    totalCommits,
    revertCount,
    revertRate: totalCommits === 0 ? 0 : revertCount / totalCommits,
    revertShas,
  };
}

export function summarizeDeployRuns(
  runs: readonly DeployRunRecord[]
): DeployRunsSummary {
  const releaseRuns = runs.filter((run) => run.kind === 'release');
  const rollbackRuns = runs.filter((run) => run.kind === 'rollback');
  const releaseCount = releaseRuns.length;
  const releaseFailures = releaseRuns.filter(
    (run) => run.conclusion === 'failure'
  ).length;
  const rollbackCount = rollbackRuns.length;
  const canaryFailures = releaseRuns.filter(
    (run) => run.canaryFailed === true
  ).length;
  return {
    releaseCount,
    releaseFailures,
    rollbackCount,
    canaryFailures,
    rollbackRate: releaseCount === 0 ? 0 : rollbackCount / releaseCount,
  };
}

export function evaluateReleaseTelemetry(
  history: CommitHistorySummary,
  deploys: DeployRunsSummary,
  thresholds: ReleaseTelemetryThresholds = DEFAULT_RELEASE_THRESHOLDS
): ReleaseTelemetryEvaluation {
  const breaches: string[] = [];
  const warnings: string[] = [];
  if (
    history.totalCommits >= thresholds.minSampleSize &&
    history.revertRate > thresholds.maxRevertRate
  ) {
    breaches.push(
      `Revert rate ${(history.revertRate * 100).toFixed(1)}% (${String(history.revertCount)}/${String(history.totalCommits)}) exceeds ${(thresholds.maxRevertRate * 100).toFixed(1)}%.`
    );
  }
  if (
    deploys.releaseCount >= thresholds.minSampleSize &&
    deploys.rollbackRate > thresholds.maxRollbackRate
  ) {
    breaches.push(
      `Rollback rate ${(deploys.rollbackRate * 100).toFixed(1)}% (${String(deploys.rollbackCount)}/${String(deploys.releaseCount)}) exceeds ${(thresholds.maxRollbackRate * 100).toFixed(1)}%.`
    );
  }
  if (deploys.canaryFailures > 0) {
    warnings.push(
      `Observed ${String(deploys.canaryFailures)} failed canary release(s).`
    );
  }
  if (deploys.releaseFailures > 0) {
    warnings.push(
      `Observed ${String(deploys.releaseFailures)} failed release run(s).`
    );
  }
  return { ok: breaches.length === 0, breaches, warnings };
}

export function formatReleaseTelemetryReport(
  history: CommitHistorySummary,
  deploys: DeployRunsSummary,
  evaluation: ReleaseTelemetryEvaluation
): string {
  const lines = [
    `Commits: ${String(history.totalCommits)} total, ${String(history.revertCount)} reverts (${(history.revertRate * 100).toFixed(1)}%)`,
    `Deploys: ${String(deploys.releaseCount)} releases (${String(deploys.releaseFailures)} failed, ${String(deploys.canaryFailures)} canary failed), ${String(deploys.rollbackCount)} rollbacks (${(deploys.rollbackRate * 100).toFixed(1)}%)`,
    `Status: ${evaluation.ok ? 'OK' : 'BREACH'}`,
    ...evaluation.breaches.map((breach) => `BREACH: ${breach}`),
    ...evaluation.warnings.map((warning) => `WARNING: ${warning}`),
  ];
  return lines.join('\n');
}

function readWindowDays(argv: readonly string[]): number {
  const raw = argv
    .find((arg) => arg.startsWith('--window-days='))
    ?.slice('--window-days='.length);
  if (raw === undefined) return 14;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Invalid --window-days value: "${raw}"`);
  }
  return parsed;
}

function readFirstParentCommits(windowDays: number): readonly CommitRecord[] {
  const raw = execFileSync(
    'git',
    [
      'log',
      '--first-parent',
      `--since=${String(windowDays)} days ago`,
      '--pretty=format:%H\t%s',
    ],
    { encoding: 'utf8' }
  );
  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => {
      const tab = line.indexOf('\t');
      return tab === -1
        ? { sha: line, subject: '' }
        : { sha: line.slice(0, tab), subject: line.slice(tab + 1) };
    });
}

function runCli(argv: readonly string[]): void {
  const windowDays = readWindowDays(argv);
  const history = summarizeCommitHistory(readFirstParentCommits(windowDays));
  const emptyDeploys = summarizeDeployRuns([]);
  const evaluation = evaluateReleaseTelemetry(history, emptyDeploys);
  if (argv.includes('--json')) {
    process.stdout.write(
      `${JSON.stringify({ windowDays, history, deploys: emptyDeploys, evaluation }, null, 2)}\n`
    );
    return;
  }
  process.stdout.write(
    `${formatReleaseTelemetryReport(history, emptyDeploys, evaluation)}\n`
  );
}

if (import.meta.main) {
  runCli(process.argv.slice(2));
}
