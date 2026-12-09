import { expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  type CompletedRun,
  type FailureIssue,
  type Gh,
  mentionsRun,
  missedFailureReport,
  NIGHTLY_ABSENCE_TITLE,
  nightlyAbsent,
  REPORT_SETTLE_MS,
  runSweep,
} from './ci-run-sweep';

const NOW = Date.parse('2026-12-01T07:00:00Z');

function completed(overrides: Partial<CompletedRun> = {}): CompletedRun {
  return {
    id: 4242,
    attempt: 1,
    name: 'Release',
    conclusion: 'failure',
    headSha: 'c'.repeat(40),
    url: 'https://github.com/o/r/actions/runs/4242',
    updatedAt: '2026-12-01T06:00:00Z',
    ...overrides,
  };
}

function issue(overrides: Partial<FailureIssue> = {}): FailureIssue {
  return {
    number: '7',
    title: 'Release is failing on main',
    state: 'OPEN',
    texts: ['Run: https://github.com/o/r/actions/runs/1000 (attempt 1)'],
    ...overrides,
  };
}

test('a failed run whose completion event filed nothing opens an issue', () => {
  expect(missedFailureReport(completed(), [], NOW)).toEqual({
    run: completed(),
    title: 'Release is failing on main',
    openIssue: undefined,
  });
});

test('a missed failure joins the open issue for its workflow', () => {
  expect(missedFailureReport(completed(), [issue()], NOW)?.openIssue).toBe('7');
});

test('a cancelled latest run is red', () => {
  expect(
    missedFailureReport(completed({ conclusion: 'cancelled' }), [], NOW)
  ).toBeDefined();
});

test('green and skipped runs are not reported', () => {
  for (const conclusion of ['success', 'skipped', 'neutral'])
    expect(
      missedFailureReport(completed({ conclusion }), [], NOW)
    ).toBeUndefined();
});

test('a run already reported in any issue, open or closed, body or comment, is never reported twice', () => {
  const reported = [
    issue({
      state: 'CLOSED',
      texts: [
        'first',
        'Run: https://github.com/o/r/actions/runs/4242 (attempt 1)',
      ],
    }),
  ];
  expect(missedFailureReport(completed(), reported, NOW)).toBeUndefined();
});

test('a run id is matched whole, not as a prefix of a longer id', () => {
  expect(mentionsRun('/actions/runs/42420', 4242)).toBe(false);
  expect(mentionsRun('/actions/runs/4242)', 4242)).toBe(true);
});

test('a run that just finished is left to its completion event', () => {
  const fresh = completed({
    updatedAt: new Date(NOW - REPORT_SETTLE_MS + 1).toISOString(),
  });
  expect(missedFailureReport(fresh, [], NOW)).toBeUndefined();
});

test('Verify Nightly is absent after a day and two hours without a run', () => {
  expect(nightlyAbsent('2026-11-30T10:23:00Z', NOW)).toBe(false);
  expect(nightlyAbsent('2026-11-30T04:59:00Z', NOW)).toBe(true);
  expect(nightlyAbsent(undefined, NOW)).toBe(true);
});

type Call = readonly string[];

function jobsAnswerFor(
  path: string,
  annotation: string | undefined
): string | undefined {
  if (path.endsWith('/annotations'))
    return annotation ?? 'Process completed with exit code 1.';
  if (!path.endsWith('/jobs')) return undefined;
  return JSON.stringify({
    id: 1,
    name: 'Promote release',
    conclusion: 'failure',
    url: 'https://github.com/o/r/actions/runs/4242/job/1',
  });
}

function world(options: {
  readonly latest: Record<string, CompletedRun | undefined>;
  readonly nightlyCreatedAt: string | undefined;
  readonly issues: readonly unknown[];
  readonly annotation?: string;
}): { readonly gh: Gh; readonly writes: Call[] } {
  const writes: Call[] = [];
  const gh: Gh = (args) => {
    if (args[0] === 'issue' && args[1] === 'list')
      return JSON.stringify(options.issues);
    if (args[0] !== 'api') {
      writes.push(args);
      return '';
    }
    const path = args.find((arg) => arg.startsWith('repos/')) ?? '';
    const jobsAnswer = jobsAnswerFor(path, options.annotation);
    if (jobsAnswer !== undefined) return jobsAnswer;
    const workflow = /workflows\/([^/]+)\/runs/.exec(path)?.[1] ?? '';
    if (!args.includes('status=completed'))
      return options.nightlyCreatedAt === undefined
        ? ''
        : JSON.stringify({ createdAt: options.nightlyCreatedAt });
    const run = options.latest[workflow];
    return run === undefined ? '' : JSON.stringify(run);
  };
  return { gh, writes };
}

function sweep(gh: Gh): readonly string[] {
  return runSweep({
    gh,
    repo: 'o/r',
    owner: 'triage',
    runUrl: 'https://github.com/o/r/actions/runs/9',
    nowMs: NOW,
  });
}

test('the sweep files one report for a missed Release failure and is idempotent once filed', () => {
  const first = world({
    latest: { 'deploy.yml': completed() },
    nightlyCreatedAt: '2026-11-30T10:23:00Z',
    issues: [],
  });
  sweep(first.gh);
  const created = first.writes.filter(
    (call) => call[0] === 'issue' && call[1] === 'create'
  );
  expect(created).toHaveLength(1);
  expect(created[0]).toContain('Release is failing on main');
  const body = present(
    present(created[0], 'created[0]')[
      present(created[0], 'created[0]').indexOf('--body') + 1
    ],
    "created[0]![created[0]!.indexOf('--body') + 1]"
  );
  expect(body).toContain('/actions/runs/4242');
  expect(body).toContain('Promote release');
  const again = world({
    latest: { 'deploy.yml': completed() },
    nightlyCreatedAt: '2026-11-30T10:23:00Z',
    issues: [
      {
        number: 8,
        title: 'Release is failing on main',
        state: 'OPEN',
        body,
        comments: [],
      },
    ],
  });
  sweep(again.gh);
  expect(again.writes.filter((call) => call[0] === 'issue')).toEqual([]);
});

test('an absent Verify Nightly opens one issue, refreshes it while absent and closes it when a run appears', () => {
  const absent = world({ latest: {}, nightlyCreatedAt: undefined, issues: [] });
  sweep(absent.gh);
  expect(
    absent.writes.filter(
      (call) => call[0] === 'issue' && call[1] === 'create'
    )[0]
  ).toContain(NIGHTLY_ABSENCE_TITLE);
  const open = {
    number: 9,
    title: NIGHTLY_ABSENCE_TITLE,
    state: 'OPEN',
    body: 'earlier',
    comments: [],
  };
  const stillAbsent = world({
    latest: {},
    nightlyCreatedAt: '2026-11-29T10:23:00Z',
    issues: [open],
  });
  sweep(stillAbsent.gh);
  expect(stillAbsent.writes.map((call) => call[1])).toEqual(['edit']);
  const back = world({
    latest: {},
    nightlyCreatedAt: '2026-12-01T06:50:00Z',
    issues: [open],
  });
  sweep(back.gh);
  expect(back.writes.map((call) => call.slice(0, 3))).toEqual([
    ['issue', 'close', '9'],
  ]);
});

test('an unreadable run history files nothing and the next tick files it', () => {
  const failing: Gh = (args) => {
    if (args[0] === 'issue' && args[1] === 'list') return '[]';
    throw new Error('GitHub answered 502');
  };
  expect(() => sweep(failing)).toThrow('502');
  const next = world({
    latest: { 'infra.yml': completed({ name: 'Infra', id: 77 }) },
    nightlyCreatedAt: '2026-11-30T10:23:00Z',
    issues: [],
  });
  sweep(next.gh);
  expect(
    next.writes.filter((call) => call[0] === 'issue' && call[1] === 'create')[0]
  ).toContain('Infra is failing on main');
});

test('a run halted by the factory-paused kill switch files no report, while any other failure still does', () => {
  const halted = world({
    latest: { 'infra.yml': completed({ name: 'Infra', id: 78 }) },
    nightlyCreatedAt: '2026-11-30T10:23:00Z',
    issues: [],
    annotation:
      'Automated infrastructure apply halted: the factory-paused label is active on an open issue.',
  });
  const lines = sweep(halted.gh);
  expect(halted.writes.filter((call) => call[0] === 'issue')).toEqual([]);
  expect(lines.join('\n')).toContain(
    'halted by the factory-paused kill switch'
  );
  const real = world({
    latest: { 'infra.yml': completed({ name: 'Infra', id: 79 }) },
    nightlyCreatedAt: '2026-11-30T10:23:00Z',
    issues: [],
  });
  sweep(real.gh);
  expect(
    real.writes.filter((call) => call[0] === 'issue' && call[1] === 'create')
  ).toHaveLength(1);
});
