import { expect, test } from 'bun:test';
import {
  durationReport,
  historyWindows,
  WORKFLOW_DURATION_SECONDS,
  type WorkflowRun,
} from './ci-duration';

function run(
  conclusion: string | null,
  seconds: number,
  status = 'completed',
  startSeconds = 0
): WorkflowRun {
  const stamp = (value: number) =>
    new Date(Date.UTC(2026, 10, 30, 0, 0, value)).toISOString();
  return {
    event: 'pull_request',
    conclusion,
    status,
    created_at: stamp(startSeconds),
    updated_at: stamp(startSeconds + seconds),
    html_url: 'https://example.test/run',
  };
}

// regression: cd-duration-omits-failures
test('duration reports count failures, cancellations and incomplete runs beside successful p95', () => {
  const { lines } = durationReport(
    'Verify PR',
    [
      run('success', 10),
      run('success', 20),
      run('failure', 1),
      run('cancelled', 2),
      run('skipped', 3),
      run(null, 0, 'queued'),
    ],
    new Date(Date.UTC(2026, 10, 30, 0, 0, 30))
  );
  const output = lines.join('\n');
  expect(output).toContain('successful p95: 20s (n=2)');
  expect(output).toContain(
    '2 successful, 1 failed, 1 cancelled, 1 skipped, 1 incomplete'
  );
});

test('duration ceilings come from the budget file and a high p95 warns before a breach', () => {
  expect(WORKFLOW_DURATION_SECONDS['Verify PR']).toEqual([
    'verify-pr.yml',
    60,
    120,
  ]);
  expect(WORKFLOW_DURATION_SECONDS['Release']).toEqual([
    'deploy.yml',
    180,
    300,
  ]);
  const { lines, missed } = durationReport(
    'Verify PR',
    [run('success', 110), run('success', 115)],
    new Date(Date.UTC(2026, 10, 30, 0, 3, 0))
  );
  const output = lines.join('\n');
  expect(missed).toBe(0);
  expect(output).toContain('successful max: 115s (n=2)');
  expect(output).toContain(
    '::warning::Verify PR p95 115s is above 80% of its 120s ceiling'
  );
});

test('a run over its ceiling is listed and fails the report', () => {
  const { lines, missed } = durationReport(
    'Verify PR',
    [run('success', 130)],
    new Date(Date.UTC(2026, 10, 30, 0, 3, 0))
  );
  expect(missed).toBe(1);
  expect(lines.at(-1)).toBe('https://example.test/run (130s, success)');
});

test('a rerun is timed from its own attempt, not from the run creation', () => {
  const rerun: WorkflowRun = {
    ...run('success', 100, 'completed', 0),
    run_started_at: new Date(Date.UTC(2026, 10, 30, 0, 10, 0)).toISOString(),
    updated_at: new Date(Date.UTC(2026, 10, 30, 0, 11, 40)).toISOString(),
  };
  const { lines, missed } = durationReport(
    'Verify PR',
    [rerun],
    new Date(Date.UTC(2026, 10, 30, 0, 12, 0))
  );
  expect(missed).toBe(0);
  expect(lines.join('\n')).toContain('successful max: 100s (n=1)');
});

const now = new Date('2026-11-30T01:00:00Z');

test('PRs must deliver timely feedback even when a change is rejected', () => {
  const report = durationReport(
    'Verify PR',
    [run('success', 60), run('failure', 61), run('cancelled', 30)],
    now
  );
  expect(report.violations).toEqual([
    'Verify PR completed p95 61s exceeds 60s',
  ]);
  expect(report.missed).toBe(0);
  expect(report.lines.join('\n')).toContain('100.00% (2/2');
});

test('a green rerun cannot erase a reliability miss and a first attempt includes its queue', () => {
  const queued = {
    ...run('success', 90),
    run_attempt: 1,
    run_started_at: '2026-11-30T00:01:00Z',
  };
  const report = durationReport(
    'Verify PR',
    [queued, { ...queued, run_attempt: 2 }],
    now
  );
  expect(report.lines.join('\n')).toContain('successful p95: 90s');
  expect(report.lines.join('\n')).toContain('50.00% (1/2');
  expect(report.violations).toContain(
    'Verify PR first-attempt verdict rate below 99%'
  );
});

test('Release counts cancelled promotions and excludes rollbacks', () => {
  const release = {
    ...run('success', 180),
    head_branch: 'main',
    event: 'push',
    display_title: 'Release · push',
  };
  const report = durationReport(
    'Release',
    [
      release,
      { ...release, conclusion: 'cancelled' },
      { ...release, display_title: 'Release · rollback' },
    ],
    now
  );
  expect(report.violations).toEqual([
    'Release first-attempt success rate below 99%',
  ]);
  expect(report.lines.join('\n')).toContain('50.00% (1/2');
});

test('a diagnostic cannot substitute for the scheduled Nightly and all-red history fails', () => {
  const nightly = {
    ...run('failure', 100),
    event: 'schedule',
    display_title: 'Verify Nightly · schedule',
  };
  const diagnostic = {
    ...nightly,
    event: 'workflow_dispatch',
    display_title: 'Verify Nightly · diagnostic gate',
    conclusion: 'success',
  };
  expect(
    durationReport('Verify Nightly', [diagnostic], now).violations
  ).toEqual(['No completed scheduled Nightly in 48 hours']);
  expect(
    durationReport('Verify Nightly', [nightly, diagnostic], now).violations
  ).toEqual(['Verify Nightly first-attempt success rate below 99%']);
});

test('a PR killed at its command deadline is a missed verdict', () => {
  const report = durationReport(
    'Verify PR',
    [run('failure', 115), run('failure', 116)],
    now
  );
  expect(report.lines.join('\n')).toContain('50.00% (1/2');
  expect(report.violations).toContain(
    'Verify PR first-attempt verdict rate below 99%'
  );
});

test.each([
  ['Verify PR', 48, 'pull_request', 'Verify PR · pr #1'],
  ['Release', 144, 'push', 'Release · push'],
  ['Verify Nightly', 1440, 'schedule', 'Verify Nightly · schedule'],
] as const)(
  '%s warns as soon as less than one fifth of the budget remains',
  (stage, goal, event, title) => {
    const report = (seconds: number) =>
      durationReport(
        stage,
        [
          {
            ...run('success', seconds),
            event,
            head_branch: 'main',
            display_title: title,
          },
        ],
        now
      );
    const warning = '::warning::' + stage + ' p95 headroom goal ≤' + goal + 's';
    expect(report(goal).lines.join('\n')).not.toContain(warning);
    expect(report(goal + 1).lines.join('\n')).toContain(warning);
    expect(report(goal + 1).violations).toEqual([]);
  }
);

test('busy PR history splits the same day into disjoint inclusive second ranges', () => {
  const now = new Date('2026-12-12T12:30:00.999Z');
  expect(historyWindows('verify-pr.yml', now)).toEqual([
    '2026-12-11T12:30:00Z..2026-12-11T18:29:59Z',
    '2026-12-11T18:30:00Z..2026-12-12T00:29:59Z',
    '2026-12-12T00:30:00Z..2026-12-12T06:29:59Z',
    '2026-12-12T06:30:00Z..2026-12-12T12:30:00Z',
  ]);
  expect(historyWindows('verify-nightly.yml', now)).toEqual([
    '2026-12-05T12:30:00Z..2026-12-12T12:30:00Z',
  ]);
});
