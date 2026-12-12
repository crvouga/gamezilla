import { describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { type CiBudgets, parseCiBudgets } from './ci-budgets';
import {
  type Breach,
  classifyBottleneck,
  decideAction,
  diagnostics,
  epochSeconds,
  findBreaches,
  type JobSnapshot,
  type RunSnapshot,
} from './ci-watchdog';
import { ghCommand, runWatchdog } from './ci-watchdog-cli';

const BUDGETS: CiBudgets = parseCiBudgets(
  readFileSync(join(import.meta.dirname, '../ci-budgets.json'), 'utf8')
);
const CREATED = '2026-12-01T10:00:00Z';
const START = epochSeconds(CREATED);

function run(overrides: Partial<RunSnapshot> = {}): RunSnapshot {
  return {
    id: 1,
    event: 'pull_request',
    path: '.github/workflows/verify-pr.yml',
    displayTitle: 'Verify PR · pr #1',
    status: 'in_progress',
    createdAt: CREATED,
    url: 'https://example.test/runs/1',
    ...overrides,
  };
}

function job(overrides: Partial<JobSnapshot> = {}): JobSnapshot {
  return {
    name: 'verify:end',
    status: 'in_progress',
    conclusion: null,
    createdAt: CREATED,
    startedAt: '2026-12-01T10:00:05Z',
    completedAt: null,
    steps: [],
    ...overrides,
  };
}

function breachOf(file: string, title: string, elapsed: number): Breach {
  const found = findBreaches(
    BUDGETS,
    [run({ path: `.github/workflows/${file}`, displayTitle: title })],
    START + elapsed
  ).breaches[0];
  if (found === undefined) throw new Error('no breach');
  return found;
}

describe('finding breaches', () => {
  test('a run inside its ceiling is left alone', () => {
    expect(findBreaches(BUDGETS, [run()], START + 120).breaches).toEqual([]);
  });

  test('a pull request run one second past 120s is a breach', () => {
    const { breaches } = findBreaches(BUDGETS, [run()], START + 121);
    expect(breaches.map((b) => [b.stage, b.elapsedSeconds])).toEqual([
      ['pr', 121],
    ]);
  });

  // regression: queued-run-escapes-stage-deadline
  test('a run that never left the queue is a breach like any other', () => {
    const { breaches } = findBreaches(
      BUDGETS,
      [run({ status: 'queued' })],
      START + 600
    );
    expect(breaches).toHaveLength(1);
  });
});

describe('stage ceilings', () => {
  test('a release run is held to 300s and a rollback to 180s', () => {
    expect(
      findBreaches(
        BUDGETS,
        [
          run({
            path: '.github/workflows/deploy.yml',
            displayTitle: 'Release · push',
          }),
        ],
        START + 301
      ).breaches[0]?.stage
    ).toBe('release');
    expect(
      findBreaches(
        BUDGETS,
        [
          run({
            path: '.github/workflows/deploy.yml',
            displayTitle: 'Release · rollback',
          }),
        ],
        START + 181
      ).breaches[0]?.stage
    ).toBe('rollback');
  });

  // regression: watchdog-flags-platform-managed-runs
  test('a run GitHub manages itself has a budget and a stuck one is cancelled', () => {
    const scan = run({
      path: 'dynamic/github-code-scanning/codeql',
      displayTitle: 'CodeQL',
      status: 'queued',
    });
    const { breaches, unbudgeted } = findBreaches(
      BUDGETS,
      [scan],
      START + 4000
    );
    expect(unbudgeted).toEqual([]);
    expect(breaches.map((b) => b.stage)).toEqual(['scanning']);
    expect(findBreaches(BUDGETS, [scan], START + 3000).breaches).toEqual([]);
  });

  test('a workflow outside every stage is reported as unbudgeted', () => {
    const rogue = run({ path: '.github/workflows/rogue.yml@refs/heads/main' });
    expect(findBreaches(BUDGETS, [rogue], START).unbudgeted).toEqual([rogue]);
  });
});

describe('deciding the action', () => {
  test('a breaching pull request run is cancelled, then force-cancelled', () => {
    const young = breachOf('verify-pr.yml', 'Verify PR · pr #1', 130);
    expect(decideAction(BUDGETS, young, [])).toBe('cancel');
    const stuck = breachOf('verify-pr.yml', 'Verify PR · pr #1', 400);
    expect(decideAction(BUDGETS, stuck, [])).toBe('force-cancel');
  });

  test('a release is never cancelled while its recovery job runs', () => {
    const late = breachOf('deploy.yml', 'Release · push', 320);
    const recovery = job({ name: 'Recover production' });
    expect(decideAction(BUDGETS, late, [recovery])).toBe('recovering');
    expect(
      decideAction(BUDGETS, late, [{ ...recovery, status: 'completed' }])
    ).toBe('cancel');
  });

  test('an infrastructure apply is cancelled gracefully and never force-cancelled', () => {
    expect(
      decideAction(BUDGETS, breachOf('infra.yml', 'Infra · push', 1900), [])
    ).toBe('cancel');
    expect(
      decideAction(BUDGETS, breachOf('infra.yml', 'Infra · push', 9000), [])
    ).toBe('cancel');
  });
});

describe('diagnostics', () => {
  const breach = breachOf('verify-pr.yml', 'Verify PR · pr #1', 130);

  test('a run with no jobs is stuck before scheduling', () => {
    expect(classifyBottleneck(breach, [], START + 130)).toContain(
      'stuck before scheduling'
    );
  });

  test('a long runner wait is called queueing', () => {
    const queued = job({ startedAt: '2026-12-01T10:01:30Z' });
    expect(classifyBottleneck(breach, [queued], START + 130)).toContain(
      'queueing'
    );
  });

  test('a long running step is called execution and names the step', () => {
    const slow = job({
      steps: [
        {
          name: 'Run the pull request gate',
          status: 'in_progress',
          startedAt: null,
          completedAt: null,
        },
      ],
    });
    const verdict = classifyBottleneck(breach, [slow], START + 130);
    expect(verdict).toContain('execution');
    expect(verdict).toContain('Run the pull request gate');
  });

  test('every job is listed slowest first', () => {
    const lines = diagnostics(
      breach,
      [
        job({
          name: 'a',
          startedAt: '2026-12-01T10:00:01Z',
          completedAt: '2026-12-01T10:00:11Z',
          status: 'completed',
          conclusion: 'success',
        }),
        job({ name: 'b', startedAt: '2026-12-01T10:00:40Z' }),
      ],
      START + 130
    );
    expect(lines[1]).toContain('- b:');
  });
});

describe('workflow-level queueing diagnostics', () => {
  test('a long wait before any job is created is called queueing', () => {
    const mobileBreach = breachOf('mobile.yml', 'Mobile · push', 1898);
    const lines = diagnostics(
      mobileBreach,
      [
        job({
          name: 'mobile:ios',
          createdAt: '2026-12-01T10:18:03Z',
          startedAt: '2026-12-01T10:18:05Z',
        }),
        job({
          name: 'mobile:play-promote',
          status: 'completed',
          conclusion: 'skipped',
          createdAt: '2026-12-01T10:18:02Z',
          startedAt: '2026-12-01T10:18:03Z',
          completedAt: '2026-12-01T10:18:02Z',
        }),
      ],
      START + 1898
    );
    expect(lines[0]).toContain('queueing');
    expect(lines[0]).toContain('1082s');
    expect(lines.join('\n')).not.toContain('ran -1s');
  });
});

function fakeGh(runs: readonly object[], calls: string[][]) {
  return (args: readonly string[]): string => {
    calls.push([...args]);
    const url = args.find((arg) => arg.startsWith('repos/')) ?? '';
    if (url.endsWith('/actions/runs') && args.includes('status=queued'))
      return runs.map((entry) => JSON.stringify(entry)).join('\n');
    if (url.endsWith('/jobs')) return '';
    return '';
  };
}

describe('the watchdog run', () => {
  test('cancels a run beyond its ceiling and fails', () => {
    const calls: string[][] = [];
    const result = runWatchdog({
      budgets: BUDGETS,
      gh: fakeGh([run({ status: 'queued' })], calls),
      repo: 'o/r',
      checkedOutWorkflows: new Set(),
      nowSeconds: START + 130,
    });
    expect(result.failed).toBe(true);
    expect(result.report).toContain('pr exceeded its 120s ceiling');
    expect(
      calls.some((c) => c.includes('repos/o/r/actions/runs/1/cancel'))
    ).toBe(true);
  });

  test('stays green and silent when every run is inside its ceiling', () => {
    const calls: string[][] = [];
    const result = runWatchdog({
      budgets: BUDGETS,
      gh: fakeGh([run()], calls),
      repo: 'o/r',
      checkedOutWorkflows: new Set(),
      nowSeconds: START + 30,
    });
    expect(result.failed).toBe(false);
    expect(calls.some((c) => c.join(' ').includes('/cancel'))).toBe(false);
  });

  test('fails when it cannot cancel an over-budget run', () => {
    const result = runWatchdog({
      budgets: BUDGETS,
      gh: (args) => {
        if (args.some((arg) => arg.endsWith('/cancel'))) throw new Error('403');
        return args.includes('status=queued') ? JSON.stringify(run()) : '';
      },
      repo: 'o/r',
      checkedOutWorkflows: new Set(),
      nowSeconds: START + 130,
    });
    expect(result.failed).toBe(true);
    expect(result.report).toContain('Cancel failed: 403');
  });
});

describe('a refused cancellation', () => {
  // regression: watchdog-flags-platform-managed-runs
  test('a run GitHub refuses to cancel is reported and does not fail the watchdog', () => {
    const result = runWatchdog({
      budgets: BUDGETS,
      gh: (args) => {
        if (args.some((arg) => arg.endsWith('/cancel')))
          throw new Error(
            'Cannot cancel a workflow run that is completed (HTTP 409)'
          );
        return args.includes('status=queued') ? JSON.stringify(run()) : '';
      },
      repo: 'o/r',
      checkedOutWorkflows: new Set(),
      nowSeconds: START + 130,
    });
    expect(result.failed).toBe(false);
    expect(result.report).toContain('GitHub refuses to cancel this run');
  });
});

describe('a sweep from another workflow', () => {
  test('a sweep from another workflow cancels but never fails its host job', () => {
    const dir = mkdtempSync(join(tmpdir(), 'watchdog-sweep-'));
    try {
      const payload = JSON.stringify(run({ status: 'queued' }));
      writeFileSync(
        join(dir, 'gh'),
        `#!/bin/sh\ncase "$*" in *status=queued*) echo '${payload}';; esac\n`,
        { mode: 0o755 }
      );
      const result = spawnSync(
        'bun',
        [join(import.meta.dirname, 'ci-watchdog-cli.ts'), '--sweep'],
        {
          env: {
            ...process.env,
            PATH: `${dir}:${process.env['PATH']}`,
            GITHUB_REPOSITORY: 'o/r',
          },
        }
      );
      expect(result.status).toBe(0);
      expect(result.stdout.toString()).toContain('exceeded its 120s ceiling');
    } finally {
      removeTree(dir);
    }
  });
});

describe('workflow scope', () => {
  test.each([
    ['pull_request', '.github/workflows/pr-only-watchdog-regression.yml', 0],
    ['pull_request', '.github/workflows/deploy.yml@refs/heads/feature', 1],
    ['push', '.github/workflows/pr-only-watchdog-regression.yml', 1],
  ])('checks an unbudgeted %s run of %s', (event, path, status) => {
    const dir = mkdtempSync(join(tmpdir(), 'watchdog-workflows-'));
    try {
      const payload = JSON.stringify(run({ event, path, status: 'queued' }));
      writeFileSync(
        join(dir, 'gh'),
        `#!/bin/sh\ncase "$*" in *status=queued*) echo '${payload}';; esac\n`,
        { mode: 0o755 }
      );
      const result = spawnSync(
        'bun',
        [join(import.meta.dirname, 'ci-watchdog-cli.ts')],
        {
          env: {
            ...process.env,
            PATH: `${dir}:${process.env['PATH']}`,
            GITHUB_REPOSITORY: 'o/r',
          },
        }
      );
      expect(result.status).toBe(status);
      expect(result.stdout.toString().includes('has no CI stage')).toBe(
        status === 1
      );
    } finally {
      removeTree(dir);
    }
  });
});

describe('the command line', () => {
  test('the command line cancels through the real gh interface', () => {
    const dir = mkdtempSync(join(tmpdir(), 'watchdog-'));
    try {
      const log = join(dir, 'calls');
      const payload = JSON.stringify(run({ status: 'queued' }));
      writeFileSync(
        join(dir, 'gh'),
        `#!/bin/sh\necho "$*" >> "${log}"\ncase "$*" in *status=queued*) echo '${payload}';; esac\n`,
        { mode: 0o755 }
      );
      const result = spawnSync(
        'bun',
        [join(import.meta.dirname, 'ci-watchdog-cli.ts')],
        {
          env: {
            ...process.env,
            PATH: `${dir}:${process.env['PATH']}`,
            GITHUB_REPOSITORY: 'o/r',
            GITHUB_STEP_SUMMARY: join(dir, 'summary'),
          },
        }
      );
      expect(result.status).toBe(1);
      expect(readFileSync(log, 'utf8')).toContain('runs/1/force-cancel');
      expect(readFileSync(join(dir, 'summary'), 'utf8')).toContain(
        'exceeded its 120s ceiling'
      );
    } finally {
      removeTree(dir);
    }
  });
});

const GH_READ_ARGS = [
  'api',
  '--paginate',
  '-X',
  'GET',
  'repos/example/ci/actions/runs',
];

describe('GitHub CLI retry recovery', () => {
  test.each([
    'gh: Server Error (HTTP 502)',
    'gh: Server Error (HTTP 500)',
    'gh: Server Error (HTTP 503)',
    'gh: Server Error (HTTP 504)',
    'Get "https://api.github.com": read tcp: connection reset by peer',
  ])('recovers after %s', (stderr) => {
    let attempts = 0;
    const delays: number[] = [];
    const output = ghCommand(
      GH_READ_ARGS,
      () => {
        attempts++;
        return {
          pid: 1,
          signal: null,
          output: [],
          status: attempts === 1 ? 1 : 0,
          stdout: attempts === 1 ? 'partial output' : 'complete output',
          stderr,
        };
      },
      (delay) => {
        delays.push(delay);
      }
    );
    expect(output).toBe('complete output');
    expect(attempts).toBe(2);
    expect(delays).toEqual([1]);
  });
});

describe('GitHub CLI retry limits', () => {
  test.each([
    ['gh: Not Found (HTTP 404)', 1],
    ['gh: Forbidden (HTTP 403)', 1],
    ['gh: Conflict (HTTP 409)', 1],
    ['gh: Server Error (HTTP 503)', 3],
  ])('bounds attempts for %s', (stderr, expectedAttempts) => {
    let attempts = 0;
    const delays: number[] = [];
    function execute() {
      attempts++;
      return {
        pid: 1,
        signal: null,
        output: [],
        status: 1,
        stdout: '',
        stderr,
      };
    }
    function sleep(delay: number) {
      delays.push(delay);
    }
    expect(() => ghCommand(GH_READ_ARGS, execute, sleep)).toThrow(stderr);
    expect(attempts).toBe(expectedAttempts);
    expect(delays).toEqual(expectedAttempts === 1 ? [] : [1, 2]);
  });
});

test('the watchdog times a run from its current attempt, not its creation', () => {
  const calls: string[][] = [];
  runWatchdog({
    budgets: BUDGETS,
    gh: fakeGh([], calls),
    repo: 'o/r',
    checkedOutWorkflows: new Set(),
    nowSeconds: START,
  });
  const filters = calls
    .flat()
    .filter((arg) => arg.startsWith('.workflow_runs[]'));
  expect(filters.length).toBeGreaterThan(0);
  for (const filter of filters)
    expect(filter).toContain('(.run_started_at // .created_at)');
});
