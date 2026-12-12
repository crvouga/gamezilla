import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NIGHTLY_REPLAY_SCALE } from '@libs/harness-ts/spec-parts';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  flattenVerifyAggregators,
  MAIN_VERIFY_TASKS,
  RELEASE_JOURNEY_PARTS,
  RELEASE_JOURNEY_TASKS,
} from './turbo-ci-run';
import { readTurboTasks } from './turbo-config';
import { CI_RUN_DEADLINE_SECONDS, taskBudgetSeconds } from './verify-budget';
import {
  failedGroups,
  formatNightlyMarkdown,
  formatNightlyTable,
  nightlyGroupNames,
  nightlyGroups,
  tracksNightlyIssue,
} from './verify-nightly-verdict';
import {
  activeProfile,
  applyProfileEnv,
  localVerifyArgs,
  NIGHTLY_SUITES,
  profileDeadlineSeconds,
  profileManifest,
  suiteDeadlineSeconds,
  verifyAggregatorTasks,
} from './verify-profile';
import { type Job, ROOT, workflow } from './verify-workflow-fixture';

const NIGHTLY = { VERIFY_PROFILE: 'nightly' };
const nightly = workflow('verify-nightly.yml');

// regression: deploy-journeys-missing-pr-browser-gate
test('the full verification catalog retains production-bundle journeys', () => {
  for (const task of RELEASE_JOURNEY_TASKS)
    expect(MAIN_VERIFY_TASKS).toContain(task);
});

function isNumberArray(value: unknown): value is number[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'number')
  );
}

function scriptsOf(text: string): Record<string, string> {
  const parsed: unknown = JSON.parse(text);
  const scripts =
    typeof parsed === 'object' && parsed !== null && 'scripts' in parsed
      ? parsed.scripts
      : undefined;
  if (typeof scripts !== 'object' || scripts === null)
    throw new Error('package.json declares no scripts');
  const out: Record<string, string> = {};
  for (const [name, command] of Object.entries(scripts)) {
    if (typeof command !== 'string')
      throw new Error(`script ${name} is not a string`);
    out[name] = command;
  }
  return out;
}

describe('verification profiles', () => {
  test('an unnamed profile is the whole gate, and an unknown one is refused', () => {
    expect(activeProfile({}).name).toBe('release');
    expect(activeProfile({ VERIFY_PROFILE: '' }).name).toBe('release');
    // regression: release-cold-slow-suites
    expect(() => activeProfile({ VERIFY_PROFILE: 'pr' })).toThrow(
      'not a verification profile'
    );
    expect(activeProfile(NIGHTLY).name).toBe('nightly');
    expect(() => activeProfile({ VERIFY_PROFILE: 'weekly' })).toThrow(
      'not a verification profile'
    );
  });

  test('the release profile adds no depth and keeps no report', () => {
    const env: NodeJS.ProcessEnv = {};
    applyProfileEnv(env);
    expect(env).toEqual({});
    expect(activeProfile(env).reports).toBe(false);
    expect(activeProfile(env).continueAfterFailure).toBe(false);
    expect(profileDeadlineSeconds(env, true)).toBeNull();
    expect(taskBudgetSeconds('@pkgs/clock-shared-ts#test', false, env)).toBe(
      300
    );
  });

  test('the nightly profile deepens the same tasks and keeps their reports', () => {
    const env: NodeJS.ProcessEnv = { ...NIGHTLY };
    applyProfileEnv(env);
    expect(env['QUINT_REPLAY_TRACES']).toBe('all');
    expect(Number(env['PBT_NUM_RUNS'])).toBeGreaterThan(40);
    expect(activeProfile(env).reports).toBe(true);
    expect(activeProfile(env).continueAfterFailure).toBe(true);
    expect(profileManifest(env)).toEqual({
      profile: 'nightly',
      env: {
        QUINT_REPLAY_TRACES: 'all',
        PBT_NUM_RUNS: present(env['PBT_NUM_RUNS'], "env['PBT_NUM_RUNS']"),
        HARNESS_FUZZ_SEEDS: present(
          env['HARNESS_FUZZ_SEEDS'],
          "env['HARNESS_FUZZ_SEEDS']"
        ),
      },
      reproduce: `QUINT_REPLAY_TRACES=all PBT_NUM_RUNS=${env['PBT_NUM_RUNS']} HARNESS_FUZZ_SEEDS=${env['HARNESS_FUZZ_SEEDS']} bun verify-nightly`,
    });
  });

  test('a depth a person asked for outranks the profile', () => {
    const env: NodeJS.ProcessEnv = { ...NIGHTLY, PBT_NUM_RUNS: '1000' };
    applyProfileEnv(env);
    expect(env['PBT_NUM_RUNS']).toBe('1000');
    expect(env['QUINT_REPLAY_TRACES']).toBe('all');
  });
});

describe('verification commands', () => {
  test('both profiles run the one gate task list; nightly only adds suites', () => {
    expect(verifyAggregatorTasks('verify', MAIN_VERIFY_TASKS)).toEqual(
      MAIN_VERIFY_TASKS
    );
    const nightly = present(
      verifyAggregatorTasks('verify-nightly', MAIN_VERIFY_TASKS),
      "verifyAggregatorTasks('verify-nightly', MAIN_VERIFY_TASKS)"
    );
    expect(nightly.slice(0, MAIN_VERIFY_TASKS.length)).toEqual([
      ...MAIN_VERIFY_TASKS,
    ]);
    const suites = Object.values(NIGHTLY_SUITES).flatMap((suite) => [
      ...suite.tasks,
    ]);
    expect(nightly.slice(MAIN_VERIFY_TASKS.length)).toEqual(suites);
    for (const task of suites) expect(MAIN_VERIFY_TASKS).not.toContain(task);
    expect(new Set(suites).size).toBe(suites.length);
    expect(verifyAggregatorTasks('lint', MAIN_VERIFY_TASKS)).toBeNull();
    expect(() =>
      verifyAggregatorTasks('verify-nightly:weekly', MAIN_VERIFY_TASKS)
    ).toThrow('not a nightly suite');
  });

  // regression: nightly-package-task-declaration
  // regression: nightly-package-owned-tasks
  test('every nightly suite task is a declared Turbo task', () => {
    const tasks = readTurboTasks(ROOT);
    for (const suite of Object.keys(NIGHTLY_SUITES))
      for (const task of flattenVerifyAggregators([`verify-nightly:${suite}`]))
        expect(Object.hasOwn(tasks, task), task).toBe(true);
  });

  test('the local commands name suites as groups', () => {
    expect(localVerifyArgs(['--force'], {})).toEqual(['verify', '--force']);
    expect(localVerifyArgs([], NIGHTLY)).toEqual(['verify-nightly']);
    expect(localVerifyArgs(['gate'], NIGHTLY)).toEqual(['verify']);
    expect(localVerifyArgs(['random', 'coverage'], NIGHTLY)).toEqual([
      'verify-nightly:random',
      'verify-nightly:coverage',
    ]);
  });

  test('a planned spec part may replay nightly what its nightly budget allows', () => {
    expect(NIGHTLY_REPLAY_SCALE).toBe(activeProfile(NIGHTLY).taskBudgetScale);
    expect(activeProfile({}).taskBudgetScale).toBe(1);
  });

  test('nightly budgets are bounded, and wider than the gate', () => {
    expect(
      taskBudgetSeconds('@pkgs/clock-shared-ts#test', false, NIGHTLY)
    ).toBe(300 * activeProfile(NIGHTLY).taskBudgetScale);
    expect(profileDeadlineSeconds(NIGHTLY, true)).toBeGreaterThan(
      CI_RUN_DEADLINE_SECONDS
    );
    expect(
      taskBudgetSeconds('@apps/product-ts#test:stack', true, NIGHTLY)
    ).toBe(NIGHTLY_SUITES.browser.deadlineSeconds);
    expect(suiteDeadlineSeconds(['verify-nightly:random'])).toBe(
      NIGHTLY_SUITES.random.deadlineSeconds
    );
    expect(suiteDeadlineSeconds(['verify'])).toBeNull();
  });
});

// regression: nightly-visual-sibling-cancelled
const FAIL_FAST: Readonly<Record<string, boolean | string>> = {
  browser: "${{ inputs.browser-journey != 'game-table' }}",
  coverage: false,
  visual: false,
};

function shardList(job: Job): number[] {
  const shard = job.strategy?.matrix?.shard ?? [1];
  if (Array.isArray(shard)) return shard;
  const all = /\|\| '(\[[\d,\s]+\])'\) \}\}$/.exec(shard);
  expect(all, shard).not.toBeNull();
  // regression: focused-browser-spec-profile-check
  expect(shard).toContain(
    "inputs.group == 'browser' && (inputs.browser-journey != '' || inputs.browser-partition != '' || inputs.browser-spec != '') && '[1]'"
  );
  const parsed: unknown = JSON.parse(
    present(present(all, 'all')[1], 'all![1]')
  );
  if (!isNumberArray(parsed)) throw new Error('shard list is not numbers');
  return parsed;
}

describe('Verify Nightly workflow', () => {
  // regression: ci-nightly-diagnostic-claims-full-verdict
  test('a successful diagnostic labels its log and report as partial verification', () => {
    const groups = nightlyGroups(
      { 'verify-nightly-performance': { result: 'success' } },
      'performance'
    );
    const table = formatNightlyTable(groups, 'performance');
    expect(table).toContain('Nightly diagnostic: performance');
    expect(table).toContain('not a complete Nightly verdict');
    expect(table).toContain('Every selected diagnostic group passed');
    expect(table).not.toContain('Every nightly group passed');
    expect(
      formatNightlyMarkdown(groups, { url: 'run', sha: 'head' }, 'performance')
    ).toContain('Nightly diagnostic: performance');
  });

  test('diagnostics verify only the requested scope and cannot stand for a full night', () => {
    expect(nightlyGroupNames()).toEqual([
      'gate',
      ...Object.keys(NIGHTLY_SUITES),
    ]);
    expect(nightlyGroupNames('visual')).toEqual(['visual']);
    expect(nightlyGroupNames('random')).toEqual(['random']);
    expect(() => nightlyGroupNames('unknown')).toThrow('Unknown nightly group');
    const needs = {
      'verify-nightly-gate': { result: 'skipped' },
      'verify-nightly-random': { result: 'success' },
    };
    expect(failedGroups(nightlyGroups(needs, 'random'))).toEqual([]);
    expect(failedGroups(nightlyGroups(needs))).toHaveLength(5);
    expect(
      present(
        failedGroups(nightlyGroups({}, 'random'))[0],
        "failedGroups(nightlyGroups({}, 'random'))[0]"
      ).result
    ).toBe('missing');
    expect(
      present(
        nightly.jobs['verify-nightly-end'],
        "nightly.jobs['verify-nightly-end']"
      ).name
    ).toContain('verify-nightly:diagnostic');
    expect(tracksNightlyIssue('random', 'refs/heads/main')).toBe(false);
    expect(tracksNightlyIssue('all', 'refs/heads/main')).toBe(true);
    expect(tracksNightlyIssue('all', 'refs/heads/branch')).toBe(false);
  });
});

describe('Verify Nightly browser runner', () => {
  // regression: nightly-browser-day-contract
  test('a browser runner takes the night of its run, or the partition a person names', () => {
    const browser = present(
      nightly.jobs['verify-nightly-browser'],
      "nightly.jobs['verify-nightly-browser']"
    );
    const run = browser.steps?.find(
      (step) => step.name === 'verify-nightly:browser'
    );
    expect(browser.permissions?.['actions']).toBe('read');
    expect(run?.env).toEqual({
      NIGHTLY_NIGHT: '${{ steps.budget.outputs.utc_day }}',
      BROWSER_PARTITION: '${{ inputs.browser-partition }}',
    });
    const inputs = present(
      nightly.on['workflow_dispatch'],
      "nightly.on['workflow_dispatch']"
    ).inputs;
    expect(inputs['browser-partition']?.default).toBe('');
  });
});

describe('Verify Nightly coverage sharding', () => {
  test('coverage shards partition coverage and formal-nightly tasks without gaps', () => {
    const first = present(
      verifyAggregatorTasks(
        'verify-nightly:coverage',
        MAIN_VERIFY_TASKS,
        undefined,
        '1/2'
      ),
      'coverage 1/2'
    );
    const second = present(
      verifyAggregatorTasks(
        'verify-nightly:coverage',
        MAIN_VERIFY_TASKS,
        undefined,
        '2/2'
      ),
      'coverage 2/2'
    );
    expect(first.every((t) => t.endsWith('#formal-nightly'))).toBe(true);
    expect(second.some((t) => t.endsWith('#formal-nightly'))).toBe(false);
    expect(second).toContain('//#task:verify:coverage');
    expect([...first, ...second].sort()).toEqual(
      [...NIGHTLY_SUITES.coverage.tasks].sort()
    );
    expect(() =>
      verifyAggregatorTasks(
        'verify-nightly:coverage',
        MAIN_VERIFY_TASKS,
        undefined,
        '3/2'
      )
    ).toThrow('Unexpected coverage shard');
  });

  test('coverage verdict aggregates both coverage shards', () => {
    const partial = nightlyGroups(
      {
        'verify-nightly-coverage': { result: 'success' },
        'verify-nightly-coverage-after-browser': { result: 'failure' },
      },
      'coverage'
    );
    expect(failedGroups(partial)).toHaveLength(1);
    const passing = nightlyGroups(
      {
        'verify-nightly-coverage': { result: 'success' },
        'verify-nightly-coverage-after-browser': { result: 'success' },
      },
      'coverage'
    );
    expect(failedGroups(passing)).toEqual([]);
  });
});

function nightlyShardEnv(suite: string, place: string) {
  if (suite === 'visual')
    return { STORYBOOK_SHARD: place, PWTEST_SHARD_WEIGHTS: expect.any(String) };
  if (suite === 'browser')
    return { NIGHTLY_SHARD: place, VERIFY_TEST_CONCURRENCY: '1' };
  return { NIGHTLY_SHARD: place };
}

describe('Verify Nightly shard spread', () => {
  // regression: nightly-visual-single-runner-timeout
  test('a suite spreads over as many shards as its profile names, each taking its share', () => {
    for (const [suite, config] of Object.entries(NIGHTLY_SUITES)) {
      const jobs = Object.entries(nightly.jobs)
        .filter(
          ([id]) =>
            id === `verify-nightly-${suite}` ||
            id.startsWith(`verify-nightly-${suite}-`)
        )
        .map(([, job]) => job);
      expect(
        jobs.flatMap(shardList).sort((a, b) => a - b),
        suite
      ).toEqual(Array.from({ length: config.shards }, (_, index) => index + 1));
      for (const job of jobs) {
        if (config.shards === 1) {
          expect(job.strategy, suite).toBeUndefined();
          continue;
        }
        const place =
          suite === 'visual' || suite === 'coverage'
            ? '${{ matrix.shard }}/' + String(config.shards)
            : '${{ matrix.shard }}/${{ strategy.job-total }}';
        expect(job.strategy?.['fail-fast'], suite).toBe(
          FAIL_FAST[suite] ?? true
        );
        expect(job.name).toBe(`verify-nightly:${suite} (${place})`);
        expect(job.env, suite).toEqual(nightlyShardEnv(suite, place));
        expect(job.steps).toEqual(present(jobs[0], 'jobs[0]').steps);
      }
    }
  });
});

// regression: release-cold-slow-suites
describe('the gate', () => {
  test('local and nightly catalogs retain the complete behavioral verification', () => {
    const gate = [...MAIN_VERIFY_TASKS];
    expect(verifyAggregatorTasks('verify', gate)).toEqual(gate);
    for (const slow of [
      'test:spec:0',
      'test:contract',
      ...RELEASE_JOURNEY_TASKS,
      'verify:board-contract',
    ])
      expect(gate).toContain(slow);
  });
});

test('the release journeys are split into parts that the scripts, turbo and the gate agree on', () => {
  const scripts = scriptsOf(
    readFileSync(join(ROOT, 'apps/product-ts/package.json'), 'utf8')
  );
  const tasks = readTurboTasks(ROOT);
  expect(RELEASE_JOURNEY_TASKS).toHaveLength(RELEASE_JOURNEY_PARTS);
  for (const [part, task] of RELEASE_JOURNEY_TASKS.entries()) {
    expect(MAIN_VERIFY_TASKS).toContain(task);
    expect(tasks[task]).toBeDefined();
    expect(scripts[`test:release-journeys:${String(part)}`]).toBe(
      `bun run scripts/test-release-journeys.ts --part=${String(part)}/${String(RELEASE_JOURNEY_PARTS)}`
    );
  }
  expect(MAIN_VERIFY_TASKS).not.toContain(
    '@apps/product-ts#test:release-journeys'
  );
});
