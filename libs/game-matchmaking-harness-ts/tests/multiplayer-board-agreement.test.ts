import { expect, test } from 'bun:test';
import { sameBoards } from '@libs/game-matchmaking-harness-ts/matched-game-world';
import { MATCH_GAME_KEY } from '@libs/game-matchmaking-shared-ts/match-room';
import type { ProductHarness } from '@libs/harness-ts/harness';
import type { HarnessWorld } from '@libs/harness-ts/spec-world';
import { fakeOpenHarness } from './fake-open-harness';
import { partialProductHarness } from './partial-harness-fixture';

const game = {
  id: 'match',
  white_id: 'alice',
  black_id: 'bob',
  fen: 'live-position',
  pgn: '',
  revision: 0,
  paused_at_ms: null,
  turn: '',
  outcome: 'black',
  reason: 'resignation',
};
const ongoing = { ...game, outcome: 'ongoing', reason: null };

function device(name: string, copy: typeof game | typeof ongoing) {
  return {
    sessionToken: () => null,
    memberId: () => name,
    currentPath: () => `/space/${name}-space`,
    localSql: () => ({
      query: async (q: { strings: readonly string[] }) =>
        q.strings.join('').includes('sync_engine_push_applied')
          ? [{ topic: `user:${name}`, last_push_seq: '7' }]
          : [copy],
    }),
    ui: {
      get: () => ({ layout: async () => null }),
      snapshotHtml: async () =>
        '<div data-testid="multiplayer-game" data-game-id="match" data-outcome="black" data-revision="0"></div>',
    },
  };
}

// A world whose reads and waits run directly against the given harness.
function worldOver(
  surface: ProductHarness,
  memo: Map<string, unknown>
): HarnessWorld {
  const open = fakeOpenHarness({
    surface,
    dispose: async () => undefined,
  });
  const read: HarnessWorld['s']['read'] = async (read, ...args) =>
    read(surface, ...args);
  const until: HarnessWorld['s']['until'] = async (read, opts) => {
    const value = await read(surface);
    const agreed = opts?.pred === undefined ? Boolean(value) : opts.pred(value);
    if (agreed) return value;
    throw new Error('until: predicate not met within 5000ms');
  };
  return {
    memo,
    calls: [],
    ctx: {
      packageName: 'game-matchmaking-harness-ts',
      featureUri: 'multiplayer-board-agreement.test.ts',
      featureName: 'multiplayer board agreement',
      scenarioName: 'failed winner read',
      scenarioLine: 41,
      tags: [],
      testId: 'matched-winner-read-loses-device-state',
    },
    s: { ...open, read, until },
  };
}

// regression: matched-winner-read-loses-device-state
test('after Alice resigns, a failed winner read identifies each device, the displayed boards, and the stored and live result', async () => {
  const harness = partialProductHarness({
    actors: new Map([
      ['alice', device('alice', ongoing)],
      ['bob', device('bob', game)],
    ]),
    harness: {
      client: async () => ({}),
      serverSql: {
        sqlClient: {
          query: async (q: { strings: readonly string[] }) =>
            q.strings.join('').includes('sync_engine_topic_seq')
              ? [{ topic: 'user:alice', n: 8 }]
              : [game],
        },
      },
      roomNode: {
        services: { read: async () => ({ [MATCH_GAME_KEY]: game }) },
      },
    },
  });
  const world = worldOver(harness, new Map([['multiplayer:game', game]]));
  const failure = await sameBoards(
    world,
    'alice',
    'bob',
    (g) => g.outcome === 'black'
  ).then(
    () => 'unexpected agreement',
    (error: Error) => error.message
  );
  for (const detail of [
    '5000ms',
    'alice.local=match@0:ongoing',
    'bob.local=match@0:black/resignation',
    'different=outcome,reason',
    'alice.pushFloor/allocated=user=7/8',
    'alice.screen=match@0:black',
    'bob.screen=match@0:black',
    'server=match@0:black/resignation',
    'room=match@0:black/resignation',
  ])
    expect(failure).toContain(detail);
});
