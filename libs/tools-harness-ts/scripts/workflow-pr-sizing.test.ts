import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { fieldOf, listItems, parseWorkflowYaml } from './workflow-yaml';

function sizingEnv(dir: string) {
  return {
    ...process.env,
    PATH: dir + ':' + process.env['PATH'],
    GITHUB_REPOSITORY: 'owner/repo',
    RUNNER_TEMP: dir,
    GITHUB_RUN_ID: '1',
    GITHUB_OUTPUT: join(dir, 'output'),
    PREVIOUS: '',
  };
}

function runnerDemand(demand?: string) {
  return {
    ACTIVE:
      demand === 'unavailable'
        ? ''
        : JSON.stringify({
            total_count:
              demand === 'incomplete' || demand === 'scope' || !demand ? 2 : 1,
            workflow_runs:
              demand === 'scope'
                ? [
                    { id: 1 },
                    {
                      id: 2,
                      path: '.github/workflows/factory-scope.yml',
                      head_sha: 'test-head',
                    },
                  ]
                : !demand
                  ? [{ id: 1 }, { id: 2 }]
                  : [{ id: 1 }],
          }),
    QUEUED: JSON.stringify({
      total_count: demand === 'queued' ? 1 : 0,
      workflow_runs: demand === 'queued' ? [{ id: 2 }] : [],
    }),
  };
}

function sizingCommand() {
  const source = parseWorkflowYaml(
    readFileSync(
      join(import.meta.dirname, '../../../.github/workflows/verify-pr.yml'),
      'utf8'
    ),
    'verify-pr.yml'
  );
  const job = fieldOf(source['jobs'], 'verify-size');
  const steps = listItems(fieldOf(job, 'steps'), 'steps');
  const command = fieldOf(steps[1], 'run');
  if (typeof command !== 'string') throw new Error('missing PR sizing');
  return command;
}

function scanJobs(active: number) {
  return JSON.stringify({
    total_count: active + 1,
    jobs: active
      ? [
          { status: 'completed' },
          ...Array.from({ length: active }, () => ({ status: 'in_progress' })),
        ]
      : [],
  });
}

test('large PRs can use spare runners beside bounded maintenance workflows', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pr-bounded-demand-'));
  try {
    writeFileSync(
      join(dir, 'gh'),
      '#!/bin/sh\ncase "$2" in */jobs?*) echo "$JOBS" ;; */actions/runs?status=queued*) echo "$QUEUED" ;; *) echo "$ACTIVE" ;; esac\n',
      { mode: 0o755 }
    );
    const bounded = ['deploy', 'ci-watchdog', 'ci-failure-issues'];
    for (const [workflows, expected, jobs = 0] of [
      [bounded, 16],
      [['codeql'], 15, 5],
      [['codeql', 'factory-scope'], 14, 5],
      [['codeql'], 16, 3],
      [['codeql'], 12, 9],
      [['codeql'], 12],
      [['codeql', 'verify-pr'], 12, 3],
      [[...bounded, 'ci-watchdog'], 12],
      [['verify-nightly'], 12],
      [['verify-pr'], 12],
    ] as const) {
      const runs = [
        { id: 1 },
        ...workflows.map((name, i) => ({
          id: i + 2,
          path:
            name === 'codeql'
              ? 'dynamic/github-code-scanning/codeql'
              : '.github/workflows/' + name + '.yml',
        })),
      ];
      const env = {
        ...sizingEnv(dir),
        ...runnerDemand('idle'),
        COUNT: '101',
        JOBS: scanJobs(jobs),
        ACTIVE: JSON.stringify({
          total_count: runs.length,
          workflow_runs: runs,
        }),
      };
      writeFileSync(env.GITHUB_OUTPUT, '');
      expect(spawnSync('bash', ['-c', sizingCommand()], { env }).status).toBe(
        0
      );
      expect(readFileSync(env.GITHUB_OUTPUT, 'utf8').trim()).toBe(
        'shards=' +
          JSON.stringify(Array.from({ length: expected }, (_, i) => i + 1))
      );
    }
  } finally {
    removeTree(dir);
  }
});

test('PR sizing accounts for shared sources, renames and runner demand', () => {
  const command = sizingCommand();
  const dir = mkdtempSync(join(tmpdir(), 'pr-size-'));
  try {
    writeFileSync(
      join(dir, 'gh'),
      '#!/bin/sh\ncase "$2" in */actions/runs?status=queued*) echo "$QUEUED" ;; */actions/runs*) echo "$ACTIVE" ;; */contents/bun.lock*) cat "$LOCK" ;; *) echo "$FILES" ;; esac\n',
      {
        mode: 0o755,
      }
    );
    for (const [count, file, expected, demand] of [
      [1, { filename: 'README.md' }, 1],
      [1, { filename: 'mise.toml' }, 12],
      [1, { filename: 'libs/harness-ts/scripts/spec-parts.ts' }, 12],
      [1, { filename: 'libs/harness-ts/turbo.json' }, 12],
      [1, { filename: 'specs/games/a.feature', status: 'removed' }, 12],
      [1, { filename: 'pkgs/turn-game-shared-ts/src/game-simulation.ts' }, 12],
      [
        1,
        {
          filename: 'other.ts',
          previous_filename: 'libs/game-simulation-shared-ts/src/replica.ts',
        },
        12,
      ],
      [8, { filename: 'apps/product-ts/src/main.tsx' }, 2],
      [1, { filename: 'pkgs/chess-board-root-harness-ts/src/scene.ts' }, 1],
      [41, { filename: 'libs/profile-client-ts/tests/example.test.ts' }, 1],
      [1, { filename: 'libs/profile-client-ts/src/profile.ts' }, 12],
      [101, { filename: 'README.md' }, 12, 'unavailable'],
      [101, { filename: 'README.md' }, 16, 'idle'],
      [101, { filename: 'README.md' }, 16, 'scope'],
      [101, { filename: 'README.md' }, 12, 'queued'],
      [101, { filename: 'README.md' }, 12, 'incomplete'],
      [1, { filename: 'README.md' }, 1, 'idle'],
    ] as const) {
      const env = {
        ...sizingEnv(dir),
        NUMBER: '1',
        ...runnerDemand(demand),
        COUNT: String(count),
        PR_HEAD: 'test-head',
        LOCK: join(import.meta.dirname, '../../../bun.lock'),
        FILES: JSON.stringify(Array.from({ length: count }, () => file)),
      };
      writeFileSync(env.GITHUB_OUTPUT, '');
      expect(spawnSync('bash', ['-c', command], { env }).status).toBe(0);
      const shards = Array.from({ length: expected }, (_, index) => index + 1);
      expect(readFileSync(env.GITHUB_OUTPUT, 'utf8').trim()).toBe(
        'shards=' + JSON.stringify(shards)
      );
    }
  } finally {
    removeTree(dir);
  }
});

function mockRunHistory(dir: string) {
  writeFileSync(
    join(dir, 'gh'),
    `#!/bin/sh
case "$2" in
  */compare/*) echo "$DELTA" ;;
  */actions/workflows/*) echo "$HISTORY" ;;
  */actions/runs/42/jobs*) echo "$JOBS" ;;
  *) exit 1 ;;
esac
`,
    { mode: 0o755 }
  );
}

test('only narrow follow-ups to substantially completed runs reduce runner demand', () => {
  const command = sizingCommand().replaceAll(
    'Date.now()',
    "Date.parse('2026-01-01T00:10:00Z')"
  );
  const dir = mkdtempSync(join(tmpdir(), 'pr-follow-up-'));
  const previous = 'a'.repeat(40);
  try {
    mockRunHistory(dir);
    const file = '.github/workflows/verify-pr.yml';
    for (const [passed, change, expected, elapsed = 50] of [
      [12, { filename: file }, 4],
      [9, { filename: 'libs/tools-harness-ts/scripts/verify.ts' }, 6],
      [8, { filename: file }, 12],
      [10, { filename: file }, 12, 121],
      [12, { filename: 'turbo.json' }, 12],
      [12, { filename: file, previous_filename: 'bun.lock' }, 12],
    ] as const) {
      const env = {
        ...sizingEnv(dir),
        COUNT: '101',
        PREVIOUS: previous,
        PR_HEAD: 'b'.repeat(40),
        DELTA: JSON.stringify({ status: 'ahead', files: [change] }),
        HISTORY: JSON.stringify({
          workflow_runs: [
            {
              id: 42,
              status: 'completed',
              head_sha: previous,
              created_at: '2026-01-01T00:00:00Z',
              updated_at: new Date(
                Date.UTC(2026, 0, 1, 0, 0, elapsed)
              ).toISOString(),
            },
          ],
        }),
        JOBS: JSON.stringify({
          total_count: 12,
          jobs: Array.from({ length: 12 }, (_, i) => ({
            name: 'verify:shards (' + String(i + 1) + '/12)',
            conclusion: i < passed ? 'success' : 'cancelled',
          })),
        }),
      };
      writeFileSync(env.GITHUB_OUTPUT, '');
      expect(spawnSync('bash', ['-c', command], { env }).status).toBe(0);
      expect(readFileSync(env.GITHUB_OUTPUT, 'utf8').trim()).toBe(
        'shards=' +
          JSON.stringify(Array.from({ length: expected }, (_, i) => i + 1))
      );
    }
  } finally {
    removeTree(dir);
  }
});

test('PR sizing reuses admission metadata without repeating file or lock requests', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pr-prefetch-'));
  try {
    writeFileSync(join(dir, 'gh'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    writeFileSync(
      join(dir, 'pr-files'),
      JSON.stringify([{ filename: 'libs/harness-ts/scripts/spec-parts.ts' }])
    );
    writeFileSync(
      join(dir, 'pr-lock'),
      readFileSync(join(import.meta.dirname, '../../../bun.lock'))
    );
    const env = { ...sizingEnv(dir), COUNT: '1' };
    expect(spawnSync('bash', ['-c', sizingCommand()], { env }).status).toBe(0);
    expect(readFileSync(env.GITHUB_OUTPUT, 'utf8').trim()).toBe(
      'shards=[1,2,3,4,5,6,7,8,9,10,11,12]'
    );
  } finally {
    removeTree(dir);
  }
});
