import { expect, test } from 'bun:test';
import {
  type CatchUpPorts,
  decideCatchUp,
  type ReleaseRun,
  reconcileProduction,
} from '@libs/infra-server-ts/production-catch-up';
import type {
  CommitRelation,
  RecordedDeployment,
} from '@libs/infra-server-ts/promotion';

const LIVE = 'a'.repeat(40);
const HEAD = 'b'.repeat(40);
const VERSION_LIVE = '11111111-1111-4111-8111-111111111111';
const VERSION_HEAD = '22222222-2222-4222-8222-222222222222';
const HEAD_LANDED = '2026-12-01T06:00:00Z';
const NOW = Date.parse('2026-12-01T09:00:00Z');

function deployment(
  createdOn: string,
  versionId: string,
  message: string
): RecordedDeployment {
  return {
    created_on: createdOn,
    versions: [{ version_id: versionId, percentage: 100 }],
    annotations: { 'workers/message': message },
  };
}

const liveBehind = [deployment('2026-12-01T05:00:00Z', VERSION_LIVE, LIVE)];

function run(overrides: Partial<ReleaseRun> = {}): ReleaseRun {
  return {
    headSha: LIVE,
    status: 'completed',
    createdAt: '2026-12-01T05:00:00Z',
    rollback: false,
    ...overrides,
  };
}

function observe(
  overrides: Partial<Parameters<typeof decideCatchUp>[0]> = {}
): Parameters<typeof decideCatchUp>[0] {
  return {
    deployments: liveBehind,
    head: { sha: HEAD, committedAt: HEAD_LANDED },
    relation: 'ahead',
    runs: [run()],
    nowMs: NOW,
    ...overrides,
  };
}

test('production behind main with no release under way requests a release', () => {
  expect(decideCatchUp(observe())).toEqual({
    kind: 'dispatch',
    liveCommit: LIVE,
  });
});

test('production already on main head is current', () => {
  expect(
    decideCatchUp(
      observe({
        deployments: [deployment('2026-12-01T06:05:00Z', VERSION_HEAD, HEAD)],
        relation: undefined,
      })
    ).kind
  ).toBe('current');
});

test('production ahead of the main head read is current', () => {
  expect(decideCatchUp(observe({ relation: 'behind' })).kind).toBe('current');
});

test('a release under way is never doubled', () => {
  for (const status of ['queued', 'in_progress', 'waiting', 'pending'])
    expect(
      decideCatchUp(observe({ runs: [run({ status, headSha: HEAD })] })).kind
    ).toBe('hold');
});

test('a release of the head that just finished is given time before another is requested', () => {
  const justFinished = run({
    headSha: HEAD,
    createdAt: '2026-12-01T08:45:00Z',
  });
  expect(decideCatchUp(observe({ runs: [justFinished] })).kind).toBe('hold');
  expect(
    decideCatchUp(
      observe({
        runs: [justFinished],
        nowMs: Date.parse('2026-12-01T09:20:00Z'),
      })
    ).kind
  ).toBe('dispatch');
});

test('a rollback after main head landed is respected', () => {
  const rolledBack = [
    ...liveBehind,
    deployment('2026-12-01T06:30:00Z', VERSION_HEAD, HEAD),
    deployment(
      '2026-12-01T07:00:00Z',
      VERSION_LIVE,
      `rollback from ${VERSION_HEAD} to ${VERSION_LIVE}`
    ),
  ];
  const decision = decideCatchUp(observe({ deployments: rolledBack }));
  expect(decision.kind).toBe('hold');
  expect(decision.kind === 'hold' && decision.reason).toContain('rolled back');
});

test('an automatic rollback of the head release is respected', () => {
  const failedSmoke = [
    ...liveBehind,
    deployment(
      '2026-12-01T06:31:00Z',
      VERSION_LIVE,
      `rollback: ${HEAD} failed its smoke check`
    ),
  ];
  expect(decideCatchUp(observe({ deployments: failedSmoke })).kind).toBe(
    'hold'
  );
});

test('a rollback request after main head landed is respected even before it reaches production', () => {
  expect(
    decideCatchUp(
      observe({
        runs: [
          run({
            headSha: HEAD,
            rollback: true,
            createdAt: '2026-12-01T07:00:00Z',
          }),
        ],
      })
    ).kind
  ).toBe('hold');
});

test('a commit landed after a rollback releases forward', () => {
  const rolledBackEarlier = [
    ...liveBehind,
    deployment(
      '2026-12-01T05:30:00Z',
      VERSION_LIVE,
      `rollback from ${VERSION_HEAD} to ${VERSION_LIVE}`
    ),
  ];
  expect(
    decideCatchUp(
      observe({
        deployments: rolledBackEarlier,
        runs: [run({ rollback: true, createdAt: '2026-12-01T05:30:00Z' })],
      })
    ).kind
  ).toBe('dispatch');
});

test('a live version without a recorded commit or an unordered history is refused, never released over', () => {
  expect(
    decideCatchUp(
      observe({
        deployments: [
          deployment('2026-12-01T05:00:00Z', VERSION_LIVE, 'manual upload'),
        ],
      })
    ).kind
  ).toBe('refuse');
  const unordered: readonly (CommitRelation | undefined)[] = [
    'diverged',
    undefined,
  ];
  for (const relation of unordered)
    expect(decideCatchUp(observe({ relation })).kind).toBe('refuse');
});

function ports(overrides: Partial<CatchUpPorts> = {}): {
  readonly ports: CatchUpPorts;
  readonly dispatched: () => number;
} {
  let dispatches = 0;
  return {
    ports: {
      deployments: async () => liveBehind,
      mainHead: async () => ({ sha: HEAD, committedAt: HEAD_LANDED }),
      relation: async () => 'ahead',
      releaseRuns: async () => [run()],
      dispatchRelease: async () => {
        dispatches += 1;
      },
      nowMs: NOW,
      ...overrides,
    },
    dispatched: () => dispatches,
  };
}

test('the reconciler requests exactly one release when production is behind', async () => {
  const world = ports();
  const outcome = await reconcileProduction(world.ports);
  expect(outcome.decision.kind).toBe('dispatch');
  expect(world.dispatched()).toBe(1);
});

test('repeating a tick after a dispatch does not request a second release', async () => {
  let runs: readonly ReleaseRun[] = [run()];
  const world = ports({ releaseRuns: async () => runs });
  await reconcileProduction(world.ports);
  runs = [
    run({ headSha: HEAD, status: 'queued', createdAt: '2026-12-01T09:00:01Z' }),
    ...runs,
  ];
  await reconcileProduction(world.ports);
  runs = [
    run({ headSha: HEAD, createdAt: '2026-12-01T09:00:01Z' }),
    ...runs.slice(1),
  ];
  await reconcileProduction(world.ports);
  expect(world.dispatched()).toBe(1);
});

test('an unreadable source requests nothing and the next tick catches up', async () => {
  const failing = ports({
    releaseRuns: async () => {
      throw new Error('GitHub answered 502');
    },
  });
  await expect(reconcileProduction(failing.ports)).rejects.toThrow('502');
  expect(failing.dispatched()).toBe(0);
  const unreadableProduction = ports({
    deployments: async () => {
      throw new Error('Cloudflare answered 503');
    },
  });
  await expect(reconcileProduction(unreadableProduction.ports)).rejects.toThrow(
    '503'
  );
  expect(unreadableProduction.dispatched()).toBe(0);
  const nextTick = ports();
  await reconcileProduction(nextTick.ports);
  expect(nextTick.dispatched()).toBe(1);
});

test('holds automated catch-up releases while factory-paused is active', async () => {
  const decision = decideCatchUp(observe({ factoryPaused: true }));
  expect(decision.kind).toBe('hold');
  expect(decision.kind === 'hold' && decision.reason).toContain(
    'factory-paused'
  );
  const world = ports({ factoryPaused: async () => true });
  const outcome = await reconcileProduction(world.ports);
  expect(outcome.decision.kind).toBe('hold');
  expect(world.dispatched()).toBe(0);
});
