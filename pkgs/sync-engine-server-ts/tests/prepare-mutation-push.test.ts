import { expect, test } from 'bun:test';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import { prepareMutationPush } from '@pkgs/sync-engine-server-ts/prepare-mutation-push';
import { syncEngineServerSchema } from '@pkgs/sync-engine-shared-ts/tables';
import type { TopicMap } from '@pkgs/sync-engine-shared-ts/topic-map';

const AUTH = {
  actorId: 'white',
  deviceId: 'phone',
  accountId: 'white',
  isAnon: false,
} as const;

const GAME_ROW = {
  id: 'game-1',
  white_id: 'white',
  black_id: 'black',
  fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
  revision: 1,
};

const SETUP_ROW = {
  id: 'setup-1',
  owner_id: 'white',
  setup: 'secret-fleet',
};

const HIDDEN_ROW = {
  id: 'game-1',
  hidden: 'secret-deck',
};

const TOPIC_MAP: TopicMap = {
  chess_multiplayer_games: {
    topics: (row) => [
      `user:${String(row['white_id'])}`,
      `user:${String(row['black_id'])}`,
    ],
  },
  chess_multiplayer_setups: {
    topics: (row) => [`user:${String(row['owner_id'])}`],
    rowImage: { publish: () => false },
  },
  chess_multiplayer_hidden: {
    topics: () => [],
    rowImage: { publish: () => false },
  },
};

async function openServerDb() {
  const db = SqlClientImplMockingbirdSqlite.open();
  await db.connect();
  await reconcileSqliteSchema(db, syncEngineServerSchema);
  return db;
}

test('internal tables outside topicMap do not drop fanout row images for synced tables', async () => {
  const db = await openServerDb();
  try {
    const push = await prepareMutationPush({
      db,
      auth: AUTH,
      captures: [
        {
          tables: [
            'chess_multiplayer_games',
            'matchmaking_owners',
            'outbox_deliveries',
            'outbox_events',
          ],
          ids: { chess_multiplayer_games: ['game-1'] },
          images: {
            chess_multiplayer_games: [GAME_ROW],
            outbox_events: [{ id: 'evt-1', payload: '{}' }],
          },
        },
      ],
      topicMap: TOPIC_MAP,
      rowImageFanout: true,
      now: () => 1_000,
    });
    expect(push.rowsByTopic?.get('user:black')).toEqual({
      chess_multiplayer_games: [GAME_ROW],
    });
    expect(push.rowsByTopic?.get('user:white')).toEqual({
      chess_multiplayer_games: [GAME_ROW],
    });
  } finally {
    await db.disconnect();
  }
});

test('a private table vetoes row images only for topics that receive it, not other peers', async () => {
  const db = await openServerDb();
  try {
    const push = await prepareMutationPush({
      db,
      auth: AUTH,
      captures: [
        {
          tables: [
            'chess_multiplayer_games',
            'chess_multiplayer_setups',
            'chess_multiplayer_hidden',
          ],
          ids: {
            chess_multiplayer_games: ['game-1'],
            chess_multiplayer_setups: ['setup-1'],
            chess_multiplayer_hidden: ['game-1'],
          },
          images: {
            chess_multiplayer_games: [GAME_ROW],
            chess_multiplayer_setups: [SETUP_ROW],
            chess_multiplayer_hidden: [HIDDEN_ROW],
          },
        },
      ],
      topicMap: TOPIC_MAP,
      rowImageFanout: true,
      now: () => 1_000,
    });
    expect(push.rowsByTopic?.get('user:white')).toBeUndefined();
    expect(push.rowsByTopic?.get('user:black')).toEqual({
      chess_multiplayer_games: [GAME_ROW],
    });
  } finally {
    await db.disconnect();
  }
});

test('a topicMap table written without post-images still drops fanout row images', async () => {
  const db = await openServerDb();
  try {
    const push = await prepareMutationPush({
      db,
      auth: AUTH,
      captures: [
        {
          tables: ['chess_multiplayer_games', 'chess_multiplayer_setups'],
          ids: { chess_multiplayer_games: ['game-1'] },
          images: { chess_multiplayer_games: [GAME_ROW] },
        },
      ],
      topicMap: TOPIC_MAP,
      rowImageFanout: true,
      now: () => 1_000,
    });
    expect(push.rowsByTopic).toBeUndefined();
  } finally {
    await db.disconnect();
  }
});

function createTrackedTopicMap() {
  let gameLookups = 0;
  let playerLookups = 0;
  let inFlight = 0;
  let maxInFlight = 0;
  const gate = Promise.withResolvers<void>();
  const resolveTable = async (
    rows: readonly Record<string, unknown>[],
    topics: readonly string[],
    count: () => void
  ) => {
    count();
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    if (inFlight >= 2) gate.resolve();
    await Promise.race([gate.promise, Promise.resolve()]);
    inFlight -= 1;
    return rows.map(() => topics);
  };
  const topicMap: TopicMap = {
    chess_multiplayer_games: {
      topics: () => ['user:white', 'user:black'],
      topicsByRow: (rows) =>
        resolveTable(rows, ['user:white', 'user:black'], () => {
          gameLookups += 1;
        }),
    },
    chess_multiplayer_players: {
      topics: () => ['user:white'],
      topicsByRow: (rows) =>
        resolveTable(rows, ['user:white'], () => {
          playerLookups += 1;
        }),
    },
  };
  return {
    topicMap,
    counts: () => ({ gameLookups, playerLookups, maxInFlight }),
  };
}

test('rowImageFanout resolves each table topics once and pipelines across tables', async () => {
  const db = await openServerDb();
  const { topicMap, counts } = createTrackedTopicMap();
  const playerRow = { id: 'player-1', owner_id: 'white', game_id: 'game-1' };
  try {
    const push = await prepareMutationPush({
      db,
      auth: AUTH,
      captures: [
        {
          tables: ['chess_multiplayer_games', 'chess_multiplayer_players'],
          ids: {
            chess_multiplayer_games: ['game-1'],
            chess_multiplayer_players: ['player-1'],
          },
          images: {
            chess_multiplayer_games: [GAME_ROW],
            chess_multiplayer_players: [playerRow],
          },
        },
      ],
      topicMap,
      rowImageFanout: true,
      now: () => 1_000,
    });
    expect(counts()).toEqual({
      gameLookups: 1,
      playerLookups: 1,
      maxInFlight: 2,
    });
    expect(push.pushSeqs.get('user:white')).toBe('1');
    expect(push.pushSeqs.get('user:black')).toBe('1');
    expect(push.rowsByTopic?.get('user:black')).toEqual({
      chess_multiplayer_games: [GAME_ROW],
    });
    expect(push.rowsByTopic?.get('user:white')).toEqual({
      chess_multiplayer_games: [GAME_ROW],
      chess_multiplayer_players: [playerRow],
    });
  } finally {
    await db.disconnect();
  }
});
