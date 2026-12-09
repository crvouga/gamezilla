import { expect, test } from 'bun:test';
import {
  DEFAULT_RELEASE_THRESHOLDS,
  evaluateReleaseTelemetry,
  formatReleaseTelemetryReport,
  isRevertCommitSubject,
  summarizeCommitHistory,
  summarizeDeployRuns,
} from './release-telemetry';

test('isRevertCommitSubject recognizes GitHub and conventional reverts only at start', () => {
  expect(isRevertCommitSubject('Revert "Add feature" (#123)')).toBe(true);
  expect(isRevertCommitSubject('revert: roll back broken flag')).toBe(true);
  expect(isRevertCommitSubject('Revert bad commit')).toBe(true);
  expect(isRevertCommitSubject('Do not revert healthy canary metrics')).toBe(
    false
  );
  expect(isRevertCommitSubject('Handle irreversible state')).toBe(false);
});

test('summarizeCommitHistory handles empty, healthy, and revert-heavy commit logs', () => {
  expect(summarizeCommitHistory([])).toEqual({
    totalCommits: 0,
    revertCount: 0,
    revertRate: 0,
    revertShas: [],
  });

  const healthy = summarizeCommitHistory([
    { sha: 'aaa1', subject: 'feat: add canary' },
    { sha: 'aaa2', subject: 'fix: tighten readiness' },
    { sha: 'aaa3', subject: 'Revert "broken change" (#99)' },
  ]);
  expect(healthy.totalCommits).toBe(3);
  expect(healthy.revertCount).toBe(1);
  expect(healthy.revertShas).toEqual(['aaa3']);
  expect(healthy.revertRate).toBeCloseTo(1 / 3);
});

test('summarizeDeployRuns aggregates releases, failures, canary failures, and rollbacks', () => {
  const summary = summarizeDeployRuns([
    { kind: 'release', conclusion: 'success' },
    { kind: 'release', conclusion: 'failure', canaryFailed: true },
    { kind: 'release', conclusion: 'success' },
    { kind: 'rollback', conclusion: 'success' },
  ]);
  expect(summary).toEqual({
    releaseCount: 3,
    releaseFailures: 1,
    rollbackCount: 1,
    canaryFailures: 1,
    rollbackRate: 1 / 3,
  });
});

test('evaluateReleaseTelemetry enforces sample minimum, flags rate breaches, and emits warnings', () => {
  const smallSample = evaluateReleaseTelemetry(
    summarizeCommitHistory([{ sha: 'r1', subject: 'Revert "one" (#1)' }]),
    summarizeDeployRuns([{ kind: 'rollback', conclusion: 'success' }])
  );
  expect(smallSample.ok).toBe(true);
  expect(smallSample.breaches).toEqual([]);

  const breached = evaluateReleaseTelemetry(
    summarizeCommitHistory([
      { sha: 'c1', subject: 'a' },
      { sha: 'c2', subject: 'b' },
      { sha: 'c3', subject: 'c' },
      { sha: 'c4', subject: 'd' },
      { sha: 'c5', subject: 'Revert "e" (#5)' },
    ]),
    summarizeDeployRuns([
      { kind: 'release', conclusion: 'success' },
      { kind: 'release', conclusion: 'failure', canaryFailed: true },
      { kind: 'release', conclusion: 'success' },
      { kind: 'release', conclusion: 'success' },
      { kind: 'release', conclusion: 'success' },
      { kind: 'rollback', conclusion: 'success' },
    ]),
    DEFAULT_RELEASE_THRESHOLDS
  );
  expect(breached.ok).toBe(false);
  expect(breached.breaches).toHaveLength(2);
  expect(breached.breaches[0]).toContain('Revert rate 20.0%');
  expect(breached.breaches[1]).toContain('Rollback rate 20.0%');
  expect(breached.warnings).toHaveLength(2);
});

test('formatReleaseTelemetryReport produces concise readable output', () => {
  const history = summarizeCommitHistory([
    { sha: 'c1', subject: 'feat: safe deploy' },
  ]);
  const deploys = summarizeDeployRuns([
    { kind: 'release', conclusion: 'success' },
  ]);
  const evaluation = evaluateReleaseTelemetry(history, deploys);
  const formatted = formatReleaseTelemetryReport(history, deploys, evaluation);
  expect(formatted).toContain('Commits: 1 total, 0 reverts (0.0%)');
  expect(formatted).toContain(
    'Deploys: 1 releases (0 failed, 0 canary failed), 0 rollbacks (0.0%)'
  );
  expect(formatted).toContain('Status: OK');
});
