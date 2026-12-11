import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseCiBudgets } from './ci-budgets';
import { epochSeconds, type RunSnapshot } from './ci-watchdog';
import { ghCommand, runWatchdog } from './ci-watchdog-cli';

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

function failure(stderr: string) {
  return { pid: 1, signal: null, output: [], status: 1, stdout: '', stderr };
}

function success(stdout: string) {
  return { pid: 1, signal: null, output: [], status: 0, stdout, stderr: '' };
}

function sweepWhereCancelFails(message: string) {
  return runWatchdog({
    budgets: BUDGETS,
    gh: (args) => {
      if (args.some((arg) => arg.endsWith('/cancel'))) throw new Error(message);
      return args.includes('status=queued') ? JSON.stringify(RUN) : '';
    },
    repo: 'o/r',
    checkedOutWorkflows: new Set(),
    nowSeconds: START + 130,
  });
}

// regression: ci-watchdog-fails-on-cancel-http-500
describe('a cancellation during a GitHub outage', () => {
  test('a run GitHub cannot cancel because of a server error is reported and does not fail the watchdog', () => {
    const result = sweepWhereCancelFails(
      'gh api -X POST repos/o/r/actions/runs/1/cancel failed: gh: HTTP 500'
    );
    expect(result.failed).toBe(false);
    expect(result.report).toContain('the next sweep retries it');
  });

  test('a cancellation answered with an unparseable body is reported and does not fail the watchdog', () => {
    const result = sweepWhereCancelFails(
      'gh api -X POST repos/o/r/actions/runs/1/cancel failed: unexpected end of JSON input'
    );
    expect(result.failed).toBe(false);
    expect(result.report).toContain('the next sweep retries it');
  });

  test('a rejected cancellation still fails the watchdog', () => {
    expect(sweepWhereCancelFails('403').failed).toBe(true);
  });
});

// regression: ci-watchdog-fails-on-cancel-http-500
describe('GitHub CLI cancel retry', () => {
  test.each(['cancel', 'force-cancel'])(
    'retries a transient failure of the idempotent %s call',
    (verb) => {
      const results = [failure('gh: HTTP 500'), success('{}')];
      const output = ghCommand(
        ['api', '-X', 'POST', `repos/example/ci/actions/runs/1/${verb}`],
        () => results.shift() ?? failure('exhausted'),
        () => undefined
      );
      expect(output).toBe('{}');
      expect(results).toEqual([]);
    }
  );

  test('retries a cancel whose response body gh cannot parse', () => {
    const results = [failure('unexpected end of JSON input'), success('{}')];
    const output = ghCommand(
      ['api', '-X', 'POST', 'repos/example/ci/actions/runs/1/force-cancel'],
      () => results.shift() ?? failure('exhausted'),
      () => undefined
    );
    expect(output).toBe('{}');
    expect(results).toEqual([]);
  });

  test('never retries a non-idempotent write', () => {
    const results = [failure('gh: Server Error (HTTP 503)'), success('{}')];
    const execute = () => results.shift() ?? failure('exhausted');
    const write = () =>
      ghCommand(['api', '-X', 'POST', 'repos/example/ci/issues'], execute);
    expect(write).toThrow('503');
    expect(results).toHaveLength(1);
  });
});
