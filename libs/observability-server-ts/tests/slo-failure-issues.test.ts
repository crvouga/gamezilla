import { describe, expect, test } from 'bun:test';
import { buildWorkItemsDocument } from '@libs/observability-server-ts/alert-evidence';
import type { WorkItemsDocument } from '@libs/observability-server-ts/alert-work-items';
import {
  formatSloIssue,
  planSloIssues,
  sloIssueTitle,
  sloItemIsPage,
} from '@libs/observability-server-ts/slo-failure-issues';
import { sloIssueId } from '@libs/observability-server-ts/slo-issue-marker';
import {
  MAX_OPEN_SLO_ISSUES,
  RESOLVED_COOLDOWN_MS,
  type SloIssue,
} from '@libs/observability-server-ts/slo-issue-plan';
import type { ObjectiveFailure } from '@pkgs/openslo-shared-ts/failure';
import { requiredValue } from './required-value';

const NOW = Date.parse('2026-12-08T07:00:00Z');
const RUN = {
  url: 'https://github.test/owner/repo/actions/runs/7',
  sha: 'abc123',
};

function failure(slo: string, environment = 'prd'): ObjectiveFailure {
  return {
    environment,
    specUri: `specs/runtime/${slo}.openslo.yaml`,
    slo,
    sloDisplayName: `Display ${slo}`,
    sloDescription: null,
    check: { kind: 'objective', objective: 'At least 99.9% are good' },
    window: '28d',
    target: 0.999,
    observed: 0.99,
    considered: 1000,
    readings: [],
    budgetRemaining: null,
    response: null,
    detail: 'observed 0.99 vs target 0.999',
  };
}

function documentOf(
  failures: readonly ObjectiveFailure[],
  environments: readonly string[] = ['prd']
): WorkItemsDocument {
  return buildWorkItemsDocument({
    failures,
    environments,
    generatedAt: '2026-12-08T07:00:00.000Z',
    ports: {
      obs: () => ({ code: 1, stdout: '', stderr: 'unavailable' }),
      report: () => undefined,
      nowMs: () => NOW,
      deadlineMs: NOW + 60_000,
    },
  });
}

function itemOf(document: WorkItemsDocument, id: string) {
  return requiredValue(
    document.items.find((item) => item.id === id),
    `work item ${id}`
  );
}

function issueFor(
  document: WorkItemsDocument,
  id: string,
  number: number,
  closedAtMs: number | null = null
): SloIssue {
  return {
    number,
    body: formatSloIssue({
      item: itemOf(document, id),
      run: RUN,
      previous: null,
      generatedAt: document.generatedAt,
    }),
    closedAtMs,
  };
}

describe('slo failure issue text', () => {
  const document = documentOf([failure('checkout')]);
  const item = itemOf(document, 'prd:checkout');

  test('the title names the environment and the objective', () => {
    expect(sloIssueTitle(item)).toBe('SLO failing in prd: Display checkout');
  });

  test('the body carries the identity marker, the run and the work item', () => {
    const body = formatSloIssue({
      item,
      run: RUN,
      previous: null,
      generatedAt: document.generatedAt,
    });
    expect(sloIssueId(body)).toBe('prd:checkout');
    expect(body).toContain(RUN.url);
    expect(body).toContain('**Failing checks**');
    expect(body).toContain('**Proves it fixed**');
  });

  test('a refreshed body keeps when the objective first failed', () => {
    const first = formatSloIssue({
      item,
      run: RUN,
      previous: null,
      generatedAt: '2026-12-01T07:00:00.000Z',
    });
    const later = formatSloIssue({
      item,
      run: RUN,
      previous: first,
      generatedAt: '2026-12-08T07:00:00.000Z',
    });
    expect(later).toContain('slo-failure-since:2026-12-01T07:00:00.000Z');
    expect(later).not.toContain('2026-12-08T07:00:00.000Z -->');
  });

  test('a body never leaks a credential in the failure detail', () => {
    const leaky = documentOf([
      {
        ...failure('checkout'),
        detail: 'postgresql://reader:hunter2-supersecret@db.example/neondb',
      },
    ]);
    const body = formatSloIssue({
      item: itemOf(leaky, 'prd:checkout'),
      run: RUN,
      previous: null,
      generatedAt: leaky.generatedAt,
    });
    expect(body).not.toContain('hunter2-supersecret');
  });
});

describe('slo failure issue severity', () => {
  test('only a page alert makes an incident', () => {
    const base = failure('checkout');
    const page = documentOf([
      {
        ...base,
        check: { kind: 'alert', policy: 'checkout-fast', severity: 'page' },
      },
    ]);
    const ticket = documentOf([
      {
        ...base,
        check: { kind: 'alert', policy: 'checkout-slow', severity: 'ticket' },
      },
    ]);
    expect(sloItemIsPage(itemOf(page, 'prd:checkout'))).toBe(true);
    expect(sloItemIsPage(itemOf(ticket, 'prd:checkout'))).toBe(false);
    expect(sloItemIsPage(itemOf(documentOf([base]), 'prd:checkout'))).toBe(
      false
    );
  });
});

describe('opening and refreshing slo failure issues', () => {
  test('a new failing objective opens one issue', () => {
    const document = documentOf([failure('checkout')]);
    const plan = planSloIssues({
      document,
      open: [],
      closed: [],
      nowMs: NOW,
    });
    expect(plan.create.map((item) => item.id)).toEqual(['prd:checkout']);
    expect(plan.update).toEqual([]);
    expect(plan.close).toEqual([]);
  });

  test('a still failing objective refreshes its open issue instead of opening another', () => {
    const document = documentOf([failure('checkout')]);
    const open = issueFor(document, 'prd:checkout', 11);
    const plan = planSloIssues({
      document,
      open: [open],
      closed: [],
      nowMs: NOW,
    });
    expect(plan.create).toEqual([]);
    expect(plan.update.map((entry) => entry.issue.number)).toEqual([11]);
  });
});

describe('closing slo failure issues', () => {
  test('a recovered objective closes its issue', () => {
    const before = documentOf([failure('checkout')]);
    const open = issueFor(before, 'prd:checkout', 11);
    const plan = planSloIssues({
      document: documentOf([], ['prd']),
      open: [open],
      closed: [],
      nowMs: NOW,
    });
    expect(plan.close.map((issue) => issue.number)).toEqual([11]);
  });

  test('an environment Health did not measure never closes its issues', () => {
    const before = documentOf([failure('checkout')]);
    const open = issueFor(before, 'prd:checkout', 11);
    const plan = planSloIssues({
      document: documentOf([], ['dev']),
      open: [open],
      closed: [],
      nowMs: NOW,
    });
    expect(plan.close).toEqual([]);
  });

  test('an issue that is not an SLO issue marker is left alone', () => {
    const plan = planSloIssues({
      document: documentOf([], ['prd']),
      open: [{ number: 3, body: 'hand written', closedAtMs: null }],
      closed: [],
      nowMs: NOW,
    });
    expect(plan.close).toEqual([]);
  });

  test('a recently closed issue holds off a replacement, an old one does not', () => {
    const document = documentOf([failure('checkout')]);
    const recent = issueFor(document, 'prd:checkout', 5, NOW - 60_000);
    const old = issueFor(
      document,
      'prd:checkout',
      6,
      NOW - RESOLVED_COOLDOWN_MS - 1
    );
    const held = planSloIssues({
      document,
      open: [],
      closed: [recent, old],
      nowMs: NOW,
    });
    expect(held.create).toEqual([]);
    expect(held.recentlyResolved.map((item) => item.id)).toEqual([
      'prd:checkout',
    ]);
    const reopened = planSloIssues({
      document,
      open: [],
      closed: [old],
      nowMs: NOW,
    });
    expect(reopened.create.map((item) => item.id)).toEqual(['prd:checkout']);
  });
});

describe('limiting slo failure issues', () => {
  test('the same objective failing in two environments is two issues', () => {
    const document = documentOf(
      [failure('checkout', 'prd'), failure('checkout', 'stg')],
      ['prd', 'stg']
    );
    const plan = planSloIssues({
      document,
      open: [],
      closed: [],
      nowMs: NOW,
    });
    expect(plan.create.map((item) => item.id).sort()).toEqual([
      'prd:checkout',
      'stg:checkout',
    ]);
  });

  test('issues beyond the open cap are left to the Health work items', () => {
    const names = Array.from(
      { length: MAX_OPEN_SLO_ISSUES + 2 },
      (_, index) => `slo-${String(index)}`
    );
    const document = documentOf(names.map((name) => failure(name)));
    const plan = planSloIssues({
      document,
      open: [],
      closed: [],
      nowMs: NOW,
    });
    expect(plan.create).toHaveLength(MAX_OPEN_SLO_ISSUES);
    expect(plan.overflow).toHaveLength(2);
  });

  test('already open issues count against the cap', () => {
    const names = Array.from(
      { length: MAX_OPEN_SLO_ISSUES + 1 },
      (_, index) => `slo-${String(index)}`
    );
    const document = documentOf(names.map((name) => failure(name)));
    const open = names
      .slice(0, MAX_OPEN_SLO_ISSUES)
      .map((name, index) => issueFor(document, `prd:${name}`, index + 1));
    const plan = planSloIssues({ document, open, closed: [], nowMs: NOW });
    expect(plan.create).toEqual([]);
    expect(plan.update).toHaveLength(MAX_OPEN_SLO_ISSUES);
    expect(plan.overflow).toHaveLength(1);
  });
});
