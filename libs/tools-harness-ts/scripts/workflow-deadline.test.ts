import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { isRecord } from './json-narrow';
import {
  fieldOf,
  listItems,
  parseWorkflowYaml,
  recordEntries,
} from './workflow-yaml';

function budgetCommand(file: string): string {
  const workflow = parseWorkflowYaml(
    readFileSync(
      join(import.meta.dirname, '../../../.github/workflows', file),
      'utf8'
    ),
    file
  );
  const commands = recordEntries(workflow['jobs'], 'jobs')
    .filter(
      ([id, job]) =>
        id !== 'verify-nightly-admission' &&
        isRecord(job) &&
        Array.isArray(job['steps'])
    )
    .map(([, job]) => listItems(fieldOf(job, 'steps'), 'steps')[0]);
  for (const command of commands) expect(fieldOf(command, 'id')).toBe('budget');
  const run = fieldOf(commands[0], 'run');
  return typeof run === 'string' ? run : '';
}

const tail = (shell: string) => shell.slice(shell.indexOf('created_epoch='));

function stageEnv(dir: string) {
  return {
    ...process.env,
    PATH: dir + ':' + process.env['PATH'],
    CREATED: '2000-01-01T00:00:00Z',
    STAGE_SECONDS: '180',
    SHARED_STARTED: '',
    SHARED_CREATED_AT: '',
    VERIFY_PROFILE: 'release',
    GITHUB_RUN_ID: '1',
    GITHUB_RUN_ATTEMPT: '1',
    GITHUB_REPOSITORY: 'owner/repo',
    RUNNER_TEMP: dir,
    GITHUB_ENV: join(dir, 'env'),
    GITHUB_PATH: join(dir, 'path'),
    GITHUB_OUTPUT: join(dir, 'output'),
    GITHUB_STEP_SUMMARY: join(dir, 'summary'),
  };
}

type StageEnv = ReturnType<typeof stageEnv>;

function runBudget(command: string, env: NodeJS.ProcessEnv): number | null {
  return spawnSync('bash', ['-c', command], { env }).status;
}

function expectIncompleteAtAdmission(command: string, env: StageEnv): void {
  expect(runBudget(command, env)).toBe(1);
  expect(readFileSync(env.GITHUB_STEP_SUMMARY, 'utf8')).toMatch(
    /Verification incomplete at job admission: \d+s elapsed since this attempt started \(budget: 180s\)/
  );
}

function expectRetriedAdmission(
  command: string,
  env: StageEnv,
  dir: string
): void {
  writeFileSync(
    join(dir, 'gh'),
    '#!/bin/sh\nif mkdir "$RUNNER_TEMP/first" 2>/dev/null; then exit 124; fi\necho "$CREATED"\n'
  );
  env.CREATED = '2099-01-01T00:00:00Z';
  expect(runBudget(command, env)).toBe(0);
  expect(readFileSync(env.GITHUB_ENV, 'utf8')).toBe(
    'CI_STAGE_DEADLINE=4070908980\n'
  );
  expect(readFileSync(env.GITHUB_OUTPUT, 'utf8').split('\n')).toContain(
    'utc_day=47117'
  );
}

function expectSharedCutoff(
  commands: readonly string[],
  env: StageEnv,
  dir: string
): void {
  writeFileSync(join(dir, 'gh'), '#!/bin/sh\nexit 124\n');
  for (const command of commands) {
    const shared = {
      ...env,
      SHARED_CREATED_AT: env.CREATED,
      GITHUB_JOB: 'verify-nightly-end',
    };
    expect(runBudget(command, shared)).toBe(0);
    shared.SHARED_CREATED_AT = '2000-01-01T00:00:00Z';
    expect(runBudget(command, shared)).toBe(1);
  }
}

function expectShellDeadline(dir: string, env: StageEnv): void {
  const shell = join(dir, 'ci-budget/ci-budget-shell');
  const body = join(dir, 'body');
  writeFileSync(body, 'exit 7');
  expect(
    spawnSync(shell, [body], { env: { ...env, CI_STAGE_DEADLINE: '1' } }).status
  ).toBe(124);
  expect(
    spawnSync(shell, [body], {
      env: { ...env, CI_STAGE_DEADLINE: '4070908980' },
    }).status
  ).toBe(7);
}

test('every stage spends one deadline across queues and sequential jobs', () => {
  const command = budgetCommand('verify-pr.yml');
  expect(tail(budgetCommand('verify-full.yml'))).toBe(tail(command));
  expect(tail(budgetCommand('health.yml'))).toBe(tail(command));
  const nightly = budgetCommand('verify-nightly.yml');
  expect(tail(nightly)).toBe(tail(command));
  const dir = mkdtempSync(join(tmpdir(), 'ci-budget-'));
  try {
    writeFileSync(join(dir, 'gh'), '#!/bin/sh\necho "$CREATED"\n', {
      mode: 0o755,
    });
    const env = stageEnv(dir);
    expectIncompleteAtAdmission(command, env);
    // regression: workflow-admission-metadata-timeout
    expectRetriedAdmission(command, env, dir);
    // regression: nightly-matrix-admission-metadata-timeout
    expectSharedCutoff([nightly, budgetCommand('verify-full.yml')], env, dir);
    expect(
      runBudget(command, { ...env, SHARED_STARTED: '1/' + env.CREATED })
    ).toBe(0);
    expect(
      runBudget(command, { ...env, SHARED_STARTED: '2/' + env.CREATED })
    ).toBe(124);
    expectShellDeadline(dir, env);
  } finally {
    removeTree(dir);
  }
});

test('a rerun gets a fresh budget from its own attempt start', () => {
  // regression: ci-budget-rerun-charged-for-earlier-attempts
  const dir = mkdtempSync(join(tmpdir(), 'ci-budget-rerun-'));
  try {
    writeFileSync(
      join(dir, 'gh'),
      [
        '#!/bin/sh',
        'echo "$@" >> "$RUNNER_TEMP/gh-calls"',
        'case "$*" in',
        '  */attempts/2*) echo "$ATTEMPT_STARTED" ;;',
        '  *) echo "2000-01-01T00:00:00Z" ;;',
        'esac',
        '',
      ].join('\n'),
      { mode: 0o755 }
    );
    const env = {
      ...stageEnv(dir),
      GITHUB_RUN_ATTEMPT: '2',
      ATTEMPT_STARTED: '2099-01-01T00:00:00Z',
    };
    for (const file of ['verify-pr.yml', 'verify-full.yml', 'health.yml']) {
      const command = budgetCommand(file);
      expect(command).toContain('/attempts/$GITHUB_RUN_ATTEMPT');
      writeFileSync(join(dir, 'env'), '');
      expect(runBudget(command, env)).toBe(0);
      expect(readFileSync(env.GITHUB_ENV, 'utf8')).toContain(
        'CI_STAGE_DEADLINE=4070908980\n'
      );
    }
    expect(readFileSync(join(dir, 'gh-calls'), 'utf8')).toContain(
      'repos/owner/repo/actions/runs/1/attempts/2'
    );
    env.ATTEMPT_STARTED = '2000-01-01T00:00:00Z';
    expect(runBudget(budgetCommand('verify-pr.yml'), env)).toBe(1);
  } finally {
    removeTree(dir);
  }
});

test('nightly admission reads the attempt start, not the run creation', () => {
  const source = readFileSync(
    join(import.meta.dirname, '../../../.github/workflows/verify-nightly.yml'),
    'utf8'
  );
  expect(source).toContain('/attempts/$GITHUB_RUN_ATTEMPT');
  expect(source).not.toMatch(/runs\/\$GITHUB_RUN_ID" --jq/);
});

test('nightly admission reserves cancellation time after a stalled gate shard', () => {
  // regression: nightly-cancellation-overruns-ceiling
  const dir = mkdtempSync(join(tmpdir(), 'nightly-cutoff-'));
  try {
    const created = '2026-11-26T19:20:20Z';
    const epoch = Date.parse(created) / 1000;
    const env = {
      ...process.env,
      PATH: dir + ':' + process.env['PATH'],
      SHARED_CREATED_AT: created,
      GITHUB_STEP_SUMMARY: join(dir, 'summary'),
    };
    writeFileSync(
      join(dir, 'date'),
      `#!/bin/sh\nif [ "$1" = "-d" ]; then echo ${epoch}; else echo ${epoch + 39 * 60}; fi\n`,
      { mode: 0o755 }
    );
    for (const file of ['verify-nightly.yml', 'verify-full.yml']) {
      const source = readFileSync(
        join(import.meta.dirname, '../../../.github/workflows', file),
        'utf8'
      );
      const seconds = source.match(
        /STAGE_SECONDS: ['"](?:\$\{\{ inputs.profile == 'nightly' && )?(\d+)/
      )?.[1];
      expect(Number(seconds)).toBe(39 * 60);
      const result = spawnSync('bash', ['-c', budgetCommand(file)], {
        env: { ...env, STAGE_SECONDS: seconds },
      });
      expect(result.status).toBe(1);
      expect(result.stdout.toString()).toContain(
        '2340s elapsed since this attempt started'
      );
    }
  } finally {
    removeTree(dir);
  }
});

test('Nightly workers leave two minutes for verdict publication', () => {
  const dir = mkdtempSync(join(tmpdir(), 'nightly-reserve-'));
  try {
    const env = {
      ...stageEnv(dir),
      VERIFY_PROFILE: 'nightly',
      STAGE_SECONDS: '2340',
      SHARED_CREATED_AT: '2099-01-01T00:00:00Z',
    };
    for (const file of ['verify-nightly.yml', 'verify-full.yml']) {
      writeFileSync(env.GITHUB_ENV, '');
      expect(
        runBudget(budgetCommand(file), { ...env, GITHUB_JOB: 'worker' })
      ).toBe(0);
      expect(readFileSync(env.GITHUB_ENV, 'utf8')).toContain(
        'CI_STAGE_DEADLINE=4070911020'
      );
    }
    writeFileSync(env.GITHUB_ENV, '');
    expect(
      runBudget(budgetCommand('verify-nightly.yml'), {
        ...env,
        GITHUB_JOB: 'verify-nightly-end',
      })
    ).toBe(0);
    expect(readFileSync(env.GITHUB_ENV, 'utf8')).toContain(
      'CI_STAGE_DEADLINE=4070911140'
    );
  } finally {
    removeTree(dir);
  }
});

function prScopeCommand(): string {
  const source = parseWorkflowYaml(
    readFileSync(
      join(import.meta.dirname, '../../../.github/workflows/verify-pr.yml'),
      'utf8'
    ),
    'verify-pr.yml'
  );
  const plan = fieldOf(source['jobs'], 'verify-shards');
  const scope = listItems(fieldOf(plan, 'steps'), 'steps').find(
    (step) => fieldOf(step, 'id') === 'scope'
  );
  const command = fieldOf(scope, 'run');
  if (typeof command !== 'string') throw new Error('Missing PR scope');
  return command;
}

test('PR scope uses the merge base and includes deleted, renamed and unusual paths', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pr-scope-'));
  try {
    const command = prScopeCommand();
    writeFileSync(
      join(dir, 'git'),
      `#!/bin/bash
[[ "$*" == "diff --no-renames --name-only -z base...head --" ]] || exit 2
printf '%b' "$CHANGED"
exit "$STATUS"
`,
      { mode: 0o755 }
    );
    const env = {
      ...stageEnv(dir),
      PR_BASE: 'base',
      PR_HEAD: 'head',
      STATUS: '0',
      CHANGED: 'README.md\\0',
    };
    expect(runBudget(command, env)).toBe(0);
    expect(readFileSync(env.GITHUB_OUTPUT, 'utf8')).toBe(
      'docs=true\ninfra=false\n'
    );
    expect(runBudget(command, { ...env, STATUS: '1' })).not.toBe(0);
    for (const [CHANGED, infra] of [
      ['README.md\\0libs/infra-server-ts/main.ts\\0', true],
      ['README.md\nSECURITY.md\\0', false],
      ['', false],
    ] as const) {
      writeFileSync(env.GITHUB_OUTPUT, '');
      expect(runBudget(command, { ...env, CHANGED })).toBe(0);
      expect(readFileSync(env.GITHUB_OUTPUT, 'utf8')).toBe(
        `docs=false\ninfra=${String(infra)}\n`
      );
    }
  } finally {
    removeTree(dir);
  }
});

test('a single runner executes the same PR gate and a missing matrix never passes', () => {
  const source = parseWorkflowYaml(
    readFileSync(
      join(import.meta.dirname, '../../../.github/workflows/verify-pr.yml'),
      'utf8'
    ),
    'verify-pr.yml'
  );
  const shards = fieldOf(source['jobs'], 'verify-shards');
  const end = fieldOf(source['jobs'], 'verify-end');
  expect(fieldOf(shards, 'if')).toBe(
    "needs.verify-size.outputs.shards != '[1]'"
  );
  expect(fieldOf(fieldOf(end, 'env'), 'VERIFY_PR_SHARD')).toBe(
    "${{ needs.verify-size.outputs.shards == '[1]' && '1/1' || '' }}"
  );
  const matrix = listItems(fieldOf(shards, 'steps'), 'steps');
  const final = listItems(fieldOf(end, 'steps'), 'steps');
  expect(final.slice(2, -2)).toEqual(matrix.slice(1, -2));
  expect(fieldOf(final.at(-2), 'if')).toBe("env.VERIFY_PR_SHARD == '1/1'");
  for (const field of ['env', 'run'])
    expect(fieldOf(final.at(-2), field)).toEqual(fieldOf(matrix.at(-2), field));
  const check = fieldOf(final[1], 'run');
  if (typeof check !== 'string') throw new Error('missing verdict guard');
  expect(
    runBudget(check, {
      SIZE_RESULT: 'failure',
      SHARDS_RESULT: 'skipped',
      VERIFY_PR_SHARD: '1/1',
    })
  ).toBe(1);
  for (const SHARDS_RESULT of [
    'success',
    'skipped',
    'failure',
    'cancelled',
    '',
  ]) {
    for (const VERIFY_PR_SHARD of ['1/1', '']) {
      const expected = VERIFY_PR_SHARD ? 'skipped' : 'success';
      expect(
        runBudget(check, {
          ...process.env,
          SIZE_RESULT: 'success',
          SHARDS_RESULT,
          VERIFY_PR_SHARD,
        })
      ).toBe(SHARDS_RESULT === expected ? 0 : 1);
    }
  }
});

test('a shallow PR checkout fetches missing history before classifying any paths', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pr-history-'));
  try {
    mkdirSync(join(dir, '.git'));
    writeFileSync(join(dir, '.git/shallow'), 'old-tip\n');
    writeFileSync(
      join(dir, 'git'),
      `#!/bin/bash
case "$1" in
  rev-list) echo old-tip ;;
  merge-base) echo base ;;
  fetch) [[ "$2" == --unshallow ]] || exit 2; exit "$STATUS" ;;
  diff) printf 'README.md\\0' ;;
  *) exit 2 ;;
esac
`,
      { mode: 0o755 }
    );
    for (const STATUS of ['0', '1']) {
      const env = {
        ...stageEnv(dir),
        PR_BASE: 'base',
        PR_HEAD: 'head',
        STATUS,
      };
      const result = spawnSync('bash', ['-c', prScopeCommand()], {
        cwd: dir,
        env,
      });
      expect(result.status).toBe(Number(STATUS));
    }
  } finally {
    removeTree(dir);
  }
});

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
        ...stageEnv(dir),
        NUMBER: '1',
        ...runnerDemand(demand),
        COUNT: String(count),
        PR_HEAD: 'test-head',
        LOCK: join(import.meta.dirname, '../../../bun.lock'),
        FILES: JSON.stringify(Array.from({ length: count }, () => file)),
      };
      writeFileSync(env.GITHUB_OUTPUT, '');
      expect(runBudget(command, env)).toBe(0);
      const shards = Array.from({ length: expected }, (_, index) => index + 1);
      expect(readFileSync(env.GITHUB_OUTPUT, 'utf8').trim()).toBe(
        'shards=' + JSON.stringify(shards)
      );
    }
  } finally {
    removeTree(dir);
  }
});
