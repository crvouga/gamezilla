// @io-wall-ok clock timers random network
import { describe, expect, test } from 'bun:test';

import { TURBO_API, TURBO_TEAM } from '@libs/secrets-shared-ts/turbo-token';
import {
  defaultVerifyConcurrency,
  flattenVerifyAggregators,
  formatDurations,
  hasRemoteCreds,
  resolveCacheFlag,
  resolveRunMode,
  resolveUi,
  runModeFlags,
  turboChildEnv,
} from './turbo-ci-run';
import { prExecutionBudget, prTaskThreads } from './turbo-ci-threads';

const GIB = 1024 ** 3;

describe('turbo-ci-run cache flags', () => {
  test('hasRemoteCreds requires a non-blank token', () => {
    expect(hasRemoteCreds({})).toBe(false);
    expect(hasRemoteCreds({ TURBO_TOKEN: '  ' })).toBe(false);
    expect(hasRemoteCreds({ TURBO_TOKEN: 'tok' })).toBe(true);
  });

  test('missing remote creds use local cache only', () => {
    expect(resolveCacheFlag({ TURBO_CACHE: 'local:rw,remote:rw' }, false)).toBe(
      'local:rw'
    );
    expect(resolveCacheFlag({}, false)).toBe('local:rw');
  });

  test('remote creds keep remote cache and honor TURBO_CACHE', () => {
    expect(resolveCacheFlag({}, true)).toBe('local:rw,remote:rw');
    expect(resolveCacheFlag({ TURBO_CACHE: 'local:r' }, true)).toBe(
      'local:r,remote:rw'
    );
    expect(resolveCacheFlag({ TURBO_CACHE: 'remote:rw' }, true)).toBe(
      'local:rw,remote:rw'
    );
  });

  test('accepts Turbo read, write, read/write and disabled modes verbatim', () => {
    for (const local of ['', 'r', 'w', 'rw']) {
      for (const remote of ['', 'r', 'w', 'rw']) {
        const cache = `local:${local},remote:${remote}`;
        expect(resolveCacheFlag({ TURBO_CACHE: cache }, true)).toBe(cache);
      }
    }
    expect(
      resolveCacheFlag({ TURBO_CACHE: ' local:rw,remote:rw ' }, true)
    ).toBe('local:rw,remote:rw');
    for (const invalid of ['', 'rw', 'local:wr', 'local:read', 'remote:x']) {
      expect(resolveCacheFlag({ TURBO_CACHE: invalid }, true)).toBe(
        'local:rw,remote:rw'
      );
    }
  });
});

describe('turbo-ci-run child env', () => {
  test('sets the Vercel TURBO_API and TURBO_TEAM when a token is present', () => {
    const env = turboChildEnv({ TURBO_TOKEN: 'tok' });
    expect(env['TURBO_API']).toBe(TURBO_API);
    expect(env['TURBO_TEAM']).toBe(TURBO_TEAM);
  });

  test('overrides any other remote cache in the environment', () => {
    const env = turboChildEnv({
      TURBO_TOKEN: 'tok',
      TURBO_API: 'https://cache.example',
      TURBO_TEAM: 'other',
    });
    expect(env['TURBO_API']).toBe(TURBO_API);
    expect(env['TURBO_TEAM']).toBe(TURBO_TEAM);
  });

  test('does not invent remote cache settings without a token', () => {
    const env = turboChildEnv({});
    expect(env['TURBO_API']).toBeUndefined();
    expect(env['TURBO_TEAM']).toBeUndefined();
  });

  test('an empty replay budget is no budget, and a set one is kept', () => {
    expect('QUINT_REPLAY_TRACES' in turboChildEnv({})).toBe(false);
    for (const empty of ['', '  '])
      expect(
        'QUINT_REPLAY_TRACES' in turboChildEnv({ QUINT_REPLAY_TRACES: empty })
      ).toBe(false);
    expect(
      turboChildEnv({ QUINT_REPLAY_TRACES: 'all' })['QUINT_REPLAY_TRACES']
    ).toBe('all');
  });

  test('disables telemetry unless the caller set it', () => {
    expect(turboChildEnv({})['TURBO_TELEMETRY_DISABLED']).toBe('1');
    expect(
      turboChildEnv({ TURBO_TELEMETRY_DISABLED: '0' })[
        'TURBO_TELEMETRY_DISABLED'
      ]
    ).toBe('0');
  });
});

describe('turbo-ci-run aggregator flatten', () => {
  test('verification expands to its leaves', () => {
    const leaves = flattenVerifyAggregators(['verify']);
    expect(leaves).toContain('@libs/tools-harness-ts#verify:root-lint');
    expect(leaves).not.toContain('verify:synthetic-population');
    expect(leaves).not.toContain('//#verify');
  });

  test('non-aggregator args pass through', () => {
    expect(flattenVerifyAggregators(['lint', 'tc'])).toEqual(['lint', 'tc']);
  });
});

describe('turbo-ci-run run mode', () => {
  test('standalone health runs only the probes and reports every failure', () => {
    expect(resolveRunMode(['health'])).toBe('health');
    expect(runModeFlags('health')).toEqual([
      '--only',
      '--continue=dependencies-successful',
    ]);
  });

  test('verification and bare tasks are plain runs', () => {
    expect(resolveRunMode(['verify'])).toBe('plain');
    expect(resolveRunMode(['lint', 'tc'])).toBe('plain');
    expect(resolveRunMode(['constructor'])).toBe('plain');
    expect(runModeFlags('plain')).toEqual([]);
  });
});

describe('turbo-ci-run durations', () => {
  test('prints the total and each phase in seconds', () => {
    expect(
      formatDurations(9_140, [
        ['plan', 1_210],
        ['prefetch', 300],
        ['turbo', 7_630],
      ])
    ).toBe(
      'turbo-ci-run: finished in 9.1s (plan 1.2s, prefetch 0.3s, turbo 7.6s)'
    );
  });

  test('a run with no timed phases prints the total alone', () => {
    expect(formatDurations(450, [])).toBe('turbo-ci-run: finished in 0.5s');
  });
});

// regression: local-verify-thread-oversubscription
test('local and remote verifications bound nested native thread pools identically', () => {
  const local = turboChildEnv({});
  const remote = turboChildEnv({ CI: 'true' });
  for (const key of [
    'RAYON_NUM_THREADS',
    'VERIFY_LINT_THREADS',
    'GOMAXPROCS',
    'JAVA_TOOL_OPTIONS',
    'JVM_GC_ARGS',
    'MODEL_VERIFY_CONCURRENCY',
  ])
    expect(local[key]).toBe(remote[key]);
  expect(local['JAVA_TOOL_OPTIONS']).toBe('-XX:ActiveProcessorCount=2');
  expect(local['MODEL_VERIFY_CONCURRENCY']).toBe('2');
  expect(local['JVM_GC_ARGS']).toBe('-XX:+UseParallelGC -Xmx4096m -Xms128m');
  expect(local['GOMAXPROCS']).toBe('1');
  expect(
    turboChildEnv({ JAVA_TOOL_OPTIONS: '-XX:ActiveProcessorCount=2' })[
      'JAVA_TOOL_OPTIONS'
    ]
  ).toBe('-XX:ActiveProcessorCount=2');
});

// regression: local-verify-thread-oversubscription
test('task slots reserve CPU capacity for nested native workers', () => {
  expect(defaultVerifyConcurrency(12, 4, 256 * GIB)).toBe(8);
  expect(defaultVerifyConcurrency(2, 1, 256 * GIB)).toBe(1);
  expect(defaultVerifyConcurrency(64, 4, 256 * GIB)).toBe(60);
});

// regression: local-verify-cgroup-memory-oversubscription
test('the default turbo concurrency fits inside the agent memory budget', () => {
  expect(defaultVerifyConcurrency(24, 4, 17885253632)).toBe(4);
  expect(defaultVerifyConcurrency(24, 4, 64 * GIB)).toBe(20);
  expect(defaultVerifyConcurrency(24, 4, 4 * GIB)).toBe(1);
});

describe('turbo UI', () => {
  test('turbo.json chooses the UI unless the caller names one', () => {
    expect(resolveUi({})).toBeUndefined();
    expect(resolveUi({ TURBO_UI: 'stream' })).toBe('stream');
    expect(resolveUi({ TURBO_UI: ' tui ' })).toBe('tui');
    expect(resolveUi({ TURBO_UI: 'fancy' })).toBeUndefined();
  });

  test("a run inside a task streams into that task's pane", () => {
    expect(resolveUi({ TURBO_HASH: 'abc', TURBO_UI: 'tui' })).toBe('stream');
  });
});

test('prTaskThreads scales thread count inversely with active PR tasks', () => {
  expect(prTaskThreads(8, 4, 1)).toBe(8);
  expect(prTaskThreads(8, 4, 2)).toBe(4);
  expect(prTaskThreads(4, 4, 1)).toBe(4);
  expect(prTaskThreads(4, 4, 3)).toBe(1);
  expect(prTaskThreads(4, 2, 10)).toBe(2);
});

test('prExecutionBudget avoids starving heavy PR tasks with fast root governance checks', () => {
  const fastTasks = [
    '@libs/tools-harness-ts#verify:secrets',
    '@libs/tools-harness-ts#verify:actionlint',
    '@libs/tools-harness-ts#verify:root-lint',
    '@libs/tools-harness-ts#verify:workflow-security',
    '@libs/tools-harness-ts#ci:syncpack',
    '@libs/tools-harness-ts#ci:cache-hygiene',
  ];
  expect(
    prExecutionBudget({
      cpus: 4,
      concurrency: 4,
      taskIds: ['@apps/harness-ts#tc', ...fastTasks],
    })
  ).toEqual({ concurrency: 4, threads: 4 });
  expect(
    prExecutionBudget({
      cpus: 4,
      concurrency: 4,
      taskIds: [
        '@apps/harness-ts#tc',
        '@apps/harness-ts#lint',
        '@pkgs/sync-engine-server-ts#lint',
        '@pkgs/sync-engine-server-ts#tc',
        ...fastTasks.slice(0, 2),
      ],
    })
  ).toEqual({ concurrency: 2, threads: 2 });
  expect(
    prExecutionBudget({
      cpus: 4,
      concurrency: 4,
      taskIds: fastTasks.slice(0, 3),
    })
  ).toEqual({ concurrency: 3, threads: 4 });
  expect(
    prExecutionBudget({
      cpus: 2,
      concurrency: 2,
      taskIds: ['@apps/harness-ts#tc', '@apps/harness-ts#lint'],
    })
  ).toEqual({ concurrency: 2, threads: 1 });
  expect(
    prExecutionBudget({
      cpus: 8,
      concurrency: 4,
      taskIds: [
        '@apps/harness-ts#tc',
        '@apps/harness-ts#lint',
        '@pkgs/sync-engine-server-ts#lint',
        '@pkgs/sync-engine-server-ts#tc',
      ],
    })
  ).toEqual({ concurrency: 4, threads: 2 });
});

test('prExecutionBudget saturates all CPUs when wide PRs have more heavy tasks than cores', () => {
  expect(
    prExecutionBudget({
      cpus: 4,
      concurrency: 4,
      taskIds: [
        '@apps/harness-ts#tc',
        '@apps/harness-ts#lint',
        '@pkgs/sync-engine-server-ts#lint',
        '@pkgs/sync-engine-server-ts#tc',
        '@libs/tools-harness-ts#tc',
        '@libs/tools-harness-ts#lint',
      ],
    })
  ).toEqual({ concurrency: 4, threads: 1 });
});
