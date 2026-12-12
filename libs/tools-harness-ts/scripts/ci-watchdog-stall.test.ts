import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseCiBudgets } from './ci-budgets';
import {
  epochSeconds,
  type JobSnapshot,
  type RunSnapshot,
} from './ci-watchdog';
import { runWatchdog } from './ci-watchdog-cli';

const BUDGETS = parseCiBudgets(
  readFileSync(join(import.meta.dirname, '../ci-budgets.json'), 'utf8')
);
const CREATED = '2026-12-01T10:00:00Z';
const START = epochSeconds(CREATED);

const HOLDER: RunSnapshot = {
  id: 1,
  event: 'pull_request_target',
  path: '.github/workflows/factory-scope.yml',
  displayTitle: 'Factory Scope · pr #1',
  status: 'in_progress',
  createdAt: CREATED,
  url: 'https://example.test/runs/1',
};

const WAITING: RunSnapshot = {
  ...HOLDER,
  id: 2,
  status: 'pending',
  url: 'https://example.test/runs/2',
};

const STALLED: JobSnapshot = {
  name: 'factory-scope',
  status: 'in_progress',
  conclusion: null,
  createdAt: CREATED,
  startedAt: '2026-12-01T10:00:03Z',
  completedAt: null,
  steps: [],
};

const WORKING: JobSnapshot = {
  ...STALLED,
  steps: [
    {
      name: 'Set up job',
      status: 'in_progress',
      startedAt: '2026-12-01T10:00:03Z',
      completedAt: null,
    },
  ],
};

function sweep(
  runs: readonly RunSnapshot[],
  holderJobs: readonly JobSnapshot[],
  cancelError?: string
) {
  const cancelled: string[] = [];
  const result = runWatchdog({
    budgets: BUDGETS,
    gh: (args) => {
      const url = args.find((arg) => arg.startsWith('repos/')) ?? '';
      if (url.endsWith('cancel')) {
        if (cancelError !== undefined) throw new Error(cancelError);
        cancelled.push(url);
        return '';
      }
      if (url.endsWith('/runs/1/jobs'))
        return holderJobs.map((job) => JSON.stringify(job)).join('\n');
      if (url.endsWith('/jobs')) return '';
      return runs
        .filter((run) => args.includes(`status=${run.status}`))
        .map((run) => JSON.stringify(run))
        .join('\n');
    },
    repo: 'o/r',
    checkedOutWorkflows: new Set(),
    nowSeconds: START + 200,
  });
  return { ...result, cancelled };
}

// regression: ci-watchdog-fails-on-a-runner-that-never-ran-a-step
describe('a runner that never ran a step', () => {
  test('is cancelled without failing the watchdog', () => {
    const result = sweep([HOLDER], [STALLED]);
    expect(result.cancelled).toEqual(['repos/o/r/actions/runs/1/cancel']);
    expect(result.failed).toBe(false);
    expect(result.report).toContain('never ran a step');
  });

  test('leaves the run queued behind it to start', () => {
    const result = sweep([HOLDER, WAITING], [STALLED]);
    expect(result.cancelled).toEqual(['repos/o/r/actions/runs/1/cancel']);
    expect(result.failed).toBe(false);
    expect(result.report).toContain('Action: blocked');
  });

  test('still fails the watchdog when the cancel is rejected', () => {
    expect(sweep([HOLDER], [STALLED], 'gh: HTTP 403').failed).toBe(true);
  });

  test('does not excuse a job that ran a step and overran', () => {
    const result = sweep([HOLDER, WAITING], [WORKING]);
    expect(result.cancelled).toEqual([
      'repos/o/r/actions/runs/1/cancel',
      'repos/o/r/actions/runs/2/cancel',
    ]);
    expect(result.failed).toBe(true);
  });

  test('does not excuse a queued run of another pull request', () => {
    const other = { ...WAITING, displayTitle: 'Factory Scope · pr #2' };
    const result = sweep([HOLDER, other], [STALLED]);
    expect(result.cancelled).toContain('repos/o/r/actions/runs/2/cancel');
    expect(result.failed).toBe(true);
  });
});
