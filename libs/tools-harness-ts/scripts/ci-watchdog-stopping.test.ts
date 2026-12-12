import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseCiBudgets } from './ci-budgets';
import {
  type Breach,
  decideAction,
  epochSeconds,
  findBreaches,
  type JobSnapshot,
  type RunSnapshot,
} from './ci-watchdog';
import { runWatchdog } from './ci-watchdog-cli';

const BUDGETS = parseCiBudgets(
  readFileSync(join(import.meta.dirname, '../ci-budgets.json'), 'utf8')
);
const CREATED = '2026-12-01T10:00:00Z';
const START = epochSeconds(CREATED);

const RUN: RunSnapshot = {
  id: 1,
  event: 'pull_request',
  path: '.github/workflows/verify-pr.yml',
  displayTitle: 'Verify PR · pr #1',
  status: 'in_progress',
  createdAt: CREATED,
  url: 'https://example.test/runs/1',
};

const RUNNING: JobSnapshot = {
  name: 'verify:shards (2/2)',
  status: 'in_progress',
  conclusion: null,
  createdAt: CREATED,
  startedAt: '2026-12-01T10:00:05Z',
  completedAt: null,
  steps: [],
};

const FAILED: JobSnapshot = {
  ...RUNNING,
  name: 'verify:shards (1/2)',
  status: 'completed',
  conclusion: 'failure',
  completedAt: '2026-12-01T10:01:57Z',
};

const QUEUED_VERDICT: JobSnapshot = {
  ...RUNNING,
  name: 'verify:end',
  status: 'queued',
  startedAt: CREATED,
};

const LATE_VERDICT: JobSnapshot = {
  ...RUNNING,
  name: 'verify:end',
  startedAt: '2026-12-01T10:02:08Z',
};

function breachOf(run: Partial<RunSnapshot>, elapsed: number): Breach {
  const found = findBreaches(BUDGETS, [{ ...RUN, ...run }], START + elapsed)
    .breaches[0];
  if (found === undefined) throw new Error('no breach');
  return found;
}

// regression: ci-watchdog-cancels-a-run-already-stopping-itself
describe('a run that already failed at its own deadline', () => {
  const young = breachOf({}, 130);

  test.each([
    ['queued', QUEUED_VERDICT],
    ['admitted after the deadline', LATE_VERDICT],
  ])('is left to finish while its verdict job is %s', (_label, verdict) => {
    expect(decideAction(BUDGETS, young, [FAILED, verdict])).toBe('stopping');
  });

  test('is cancelled while a job admitted before the deadline still runs', () => {
    expect(decideAction(BUDGETS, young, [FAILED, RUNNING])).toBe('cancel');
  });

  test('is cancelled when no job has failed', () => {
    expect(decideAction(BUDGETS, young, [LATE_VERDICT])).toBe('cancel');
  });

  test('is force-cancelled once it outlives the grace period', () => {
    expect(
      decideAction(BUDGETS, breachOf({}, 241), [FAILED, QUEUED_VERDICT])
    ).toBe('force-cancel');
  });

  test('is cancelled in a stage that has no deadline of its own', () => {
    const mobile = breachOf(
      {
        path: '.github/workflows/mobile.yml',
        displayTitle: 'Mobile · push',
      },
      1830
    );
    expect(decideAction(BUDGETS, mobile, [FAILED, QUEUED_VERDICT])).toBe(
      'cancel'
    );
  });

  test('is reported without being cancelled or failing the watchdog', () => {
    const calls: string[] = [];
    const result = runWatchdog({
      budgets: BUDGETS,
      gh: (args) => {
        calls.push(args.join(' '));
        if (args.some((arg) => arg.endsWith('/jobs')))
          return [FAILED, QUEUED_VERDICT]
            .map((entry) => JSON.stringify(entry))
            .join('\n');
        return args.includes('status=queued') ? JSON.stringify(RUN) : '';
      },
      repo: 'o/r',
      checkedOutWorkflows: new Set(),
      nowSeconds: START + 130,
    });
    expect(result.failed).toBe(false);
    expect(result.report).toContain('pr exceeded its 120s ceiling');
    expect(result.report).toContain('Action: stopping');
    expect(calls.some((call) => call.includes('/cancel'))).toBe(false);
  });
});
