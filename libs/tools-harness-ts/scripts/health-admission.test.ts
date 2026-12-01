import { expect, test } from 'bun:test';
import {
  admit,
  CHECK_OWED_AFTER_MS,
  executedCheckStart,
  type Gh,
  healthAdmission,
} from './health-admission';

const NOW = Date.parse('2026-12-02T06:45:00Z');
const YESTERDAY = '2026-12-01T06:45:00Z';
const TWO_DAYS_AGO = '2026-11-30T06:45:00Z';

test('a requested check always runs, even during a release', () => {
  expect(
    healthAdmission({
      event: 'workflow_dispatch',
      activeReleases: 3,
      lastCheckStartedAt: YESTERDAY,
      nowMs: NOW,
    }).run
  ).toBe(true);
});

test('a scheduled check with no release under way runs', () => {
  expect(
    healthAdmission({
      event: 'schedule',
      activeReleases: 0,
      lastCheckStartedAt: YESTERDAY,
      nowMs: NOW,
    }).run
  ).toBe(true);
});

// regression: deploy-and-health-share-the-environment
test('a scheduled check yields to a release under way when yesterday was checked', () => {
  const admission = healthAdmission({
    event: 'schedule',
    activeReleases: 1,
    lastCheckStartedAt: YESTERDAY,
    nowMs: NOW,
  });
  expect(admission.run).toBe(false);
  expect(admission.reason).toContain('yields');
});

test('a scheduled check never yields two days in a row', () => {
  for (const lastCheckStartedAt of [TWO_DAYS_AGO, undefined])
    expect(
      healthAdmission({
        event: 'schedule',
        activeReleases: 2,
        lastCheckStartedAt,
        nowMs: NOW,
      }).run
    ).toBe(true);
  expect(
    healthAdmission({
      event: 'schedule',
      activeReleases: 2,
      lastCheckStartedAt: new Date(NOW - CHECK_OWED_AFTER_MS).toISOString(),
      nowMs: NOW,
    }).run
  ).toBe(true);
});

test('a skipped or unfinished production check is not a check that ran', () => {
  expect(
    executedCheckStart([
      { name: 'health:prd', conclusion: 'skipped', startedAt: YESTERDAY },
      { name: 'health:idle', conclusion: 'success', startedAt: YESTERDAY },
    ])
  ).toBeUndefined();
  expect(
    executedCheckStart([
      { name: 'health:prd', conclusion: 'failure', startedAt: YESTERDAY },
    ])
  ).toBe(YESTERDAY);
});

function fakeGh(routes: Record<string, string>): Gh {
  return (args) => {
    const path = args.find((arg) => arg.startsWith('repos/')) ?? '';
    const route = Object.keys(routes).find((key) => path.endsWith(key));
    if (route === undefined) throw new Error(`unexpected gh call ${path}`);
    return routes[route] ?? '';
  };
}

test('the run history decides: yesterday skipped, so today runs through a release', () => {
  const gh = fakeGh({
    'deploy.yml/runs': '{"status":"in_progress"}\n{"status":"completed"}',
    'health.yml/runs': '{"id":2}\n{"id":1}',
    'runs/2/jobs': JSON.stringify({
      name: 'health:prd',
      conclusion: 'skipped',
      startedAt: YESTERDAY,
    }),
    'runs/1/jobs': JSON.stringify({
      name: 'health:prd',
      conclusion: 'success',
      startedAt: TWO_DAYS_AGO,
    }),
  });
  expect(admit({ gh, repo: 'o/r', event: 'schedule', nowMs: NOW }).run).toBe(
    true
  );
});

test('an unreadable run history fails the admission instead of skipping the check', () => {
  const gh: Gh = () => {
    throw new Error('GitHub answered 502');
  };
  expect(() =>
    admit({ gh, repo: 'o/r', event: 'schedule', nowMs: NOW })
  ).toThrow('502');
});
