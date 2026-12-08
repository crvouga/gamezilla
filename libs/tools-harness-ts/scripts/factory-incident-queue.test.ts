import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { loadFactoryConfig } from './factory-config';
import type { FactoryIssue } from './factory-github';
import { issueCandidates } from './factory-queue';

const config = loadFactoryConfig(join(import.meta.dirname, '../../..'));

function issue(
  number: number,
  labels: readonly string[],
  createdAt: string
): FactoryIssue {
  return {
    number,
    title: `issue ${String(number)}`,
    body: '',
    labels,
    author: 'github-actions[bot]',
    createdAt,
    open: true,
  };
}

function order(issues: readonly FactoryIssue[]): readonly number[] {
  return issueCandidates(config, { issues, pulls: [], branches: [] }).map(
    (entry) => entry.number
  );
}

test('a page-severity incident is claimed before every older issue', () => {
  const queued = order([
    issue(1, ['agent-ready', 'bug-report'], '2026-12-01T00:00:00Z'),
    issue(2, ['agent-ready', 'slo-failure'], '2026-12-02T00:00:00Z'),
    issue(3, ['agent-ready', 'ci-failure'], '2026-12-03T00:00:00Z'),
    issue(
      4,
      ['agent-ready', 'slo-failure', 'incident'],
      '2026-12-08T00:00:00Z'
    ),
  ]);
  expect(queued).toEqual([4, 3, 2, 1]);
});

test('an SLO failure outranks a bug report but not a broken workflow', () => {
  const queued = order([
    issue(1, ['agent-ready', 'slo-failure'], '2026-12-05T00:00:00Z'),
    issue(2, ['agent-ready', 'bug-report'], '2026-12-01T00:00:00Z'),
    issue(3, ['agent-ready', 'ci-failure'], '2026-12-06T00:00:00Z'),
  ]);
  expect(queued).toEqual([3, 1, 2]);
});

test('an SLO failure issue the factory sent to triage is not claimed again', () => {
  expect(
    order([
      issue(
        1,
        ['agent-ready', 'slo-failure', 'triage'],
        '2026-12-01T00:00:00Z'
      ),
    ])
  ).toEqual([]);
});
