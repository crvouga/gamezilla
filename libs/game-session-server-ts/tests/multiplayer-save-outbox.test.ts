import { expect, test } from 'bun:test';
import { MultiplayerGameChanged } from '@libs/game-matchmaking-shared-ts/match-room';
import {
  MULTIPLAYER_NOTICE_NAMESPACE,
  MULTIPLAYER_TURN_NOTICE,
  MultiplayerNoticesDue,
} from '@libs/game-matchmaking-shared-ts/multiplayer-notices';
import { createMultiplayerNoticesConsumer } from '@libs/game-session-server-ts/multiplayer-notices-consumer';
import { registerMatchRoomConsumers } from '@libs/game-session-server-ts/multiplayer-room-server';
import { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import type { RoomServicePort } from '@pkgs/room-root-shared-ts/room-service';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import {
  createTurnGames,
  type GameRules,
} from '@pkgs/turn-game-shared-ts/game-rules';

const stubRules: GameRules = {
  id: 'stub-turn',
  recognizes: (position) => position.startsWith('stub:'),
  initial: () => 'stub:0',
  play: () => null,
  replay: () => 'stub:0',
  legal: () => [],
  canWin: () => true,
  moves: () => [],
};

const GAMES = createTurnGames([{ rules: stubRules, capabilities: {} }]);

test('match-room-state consumer prepares room delivery outside any SQL transaction', async () => {
  const sent: string[] = [];
  const rooms: RoomServicePort = {
    send: async (topic) => {
      sent.push(topic);
      return { ok: true, state: {} };
    },
    read: async () => ({}),
    disconnect: async () => undefined,
    setAvailability: async () => undefined,
    eraseIdentity: async () => undefined,
  };
  const registry = new OutboxConsumerRegistry();
  registerMatchRoomConsumers(registry, rooms);
  const consumer = registry.consumersForType(MultiplayerGameChanged.type)[0];
  expect(consumer).toBeDefined();
  expect(consumer?.prepareAndBind).toBeDefined();
});

const DAILY_GAME_ROW = {
  id: 'game-1',
  white_id: 'alice',
  black_id: 'bob',
  red_id: null,
  blue_id: null,
  fen: 'stub:1',
  pgn: '',
  revision: 1,
  turn: 'bob',
  outcome: 'ongoing',
  reason: null,
  time_control: '1d',
  white_ms: 86_400_000,
  black_ms: 86_400_000,
  red_ms: null,
  blue_ms: null,
  clock_at_ms: 1_000,
  paused_at_ms: null,
  draw_offer_by: null,
  rematch_offer_by: null,
  rematch_of: null,
  white_rating: null,
  black_rating: null,
  red_rating: null,
  blue_rating: null,
  white_rating_diff: null,
  black_rating_diff: null,
  red_rating_diff: null,
  blue_rating_diff: null,
  draw_votes: null,
  rematch_votes: null,
  setup_ready: null,
};

function storedTurnNotice(id: string) {
  return {
    id,
    user_id: 'bob',
    source_namespace: MULTIPLAYER_NOTICE_NAMESPACE,
    source_type: MULTIPLAYER_TURN_NOTICE,
    source_id: 'game-1',
    category: 'action_required',
    priority: 10,
    group_key: `${MULTIPLAYER_NOTICE_NAMESPACE}:multiplayer-turns`,
    title: 'Your turn',
    subtitle: null,
    body: null,
    icon_key: null,
    avatar_fallback_label: null,
    avatar_config: null,
    deep_link_path: null,
    deep_link_params: null,
    actions: null,
    payload: '{}',
    expires_at: null,
    read_at: null,
    archived_at: null,
    dismissed_at: null,
    active: true,
    created_at: '2026-12-09T00:00:00.000Z',
    updated_at: '2026-12-09T00:00:00.000Z',
  };
}

function isRowObject(value: unknown): boolean {
  return typeof value === 'object' && value !== null;
}

function isRowRecords<T extends Record<string, unknown>>(
  rows: readonly unknown[]
): rows is T[] {
  return rows.every(isRowObject);
}

function noticeFixtureRows(
  text: string,
  values: readonly unknown[],
  includeProfiles: boolean
): unknown[] {
  if (text.includes('multiplayer_games')) return [DAILY_GAME_ROW];
  if (includeProfiles && text.includes('FROM profile')) {
    const id = String(values[0] ?? '');
    return [{ id, username: id, avatar_config: null }];
  }
  if (includeProfiles && text.includes('FROM notifications')) {
    return [storedTurnNotice(String(values[0] ?? 'n-1'))];
  }
  return [];
}

function createNoticeTx(
  includeProfiles: boolean,
  statements?: string[]
): SqlTx {
  return {
    query: async <T extends Record<string, unknown>>(q: {
      readonly sql: string;
      readonly values: readonly unknown[];
    }): Promise<T[]> => {
      const text = q.sql.trim();
      statements?.push(text);
      const rows = noticeFixtureRows(text, q.values, includeProfiles);
      if (!isRowRecords<T>(rows)) throw new TypeError('fake rows');
      return rows;
    },
    run: async () => ({
      changes: includeProfiles ? 1 : 0,
      lastInsertRowid: 0,
    }),
  };
}

test('multiplayer-notices consumer reads each player profile once and skips notifications when no profiles exist', async () => {
  const consumer = createMultiplayerNoticesConsumer(GAMES);
  const statements: string[] = [];
  let id = 0;
  const result = await consumer.handler(
    {
      tx: createNoticeTx(true, statements),
      clock: { now: () => 2_000 },
      createId: () => `id-${++id}`,
    },
    MultiplayerNoticesDue({ gameId: 'game-1' }).payload
  );

  expect(
    statements.filter((text) => text.includes('FROM profile'))
  ).toHaveLength(2);
  expect(result?.notifyUserIds).toEqual(['alice', 'bob']);

  const emptyResult = await consumer.handler(
    {
      tx: createNoticeTx(false),
      clock: { now: () => 2_000 },
      createId: () => `id-${++id}`,
    },
    MultiplayerNoticesDue({ gameId: 'game-1' }).payload
  );
  expect(emptyResult?.notifyUserIds ?? []).toEqual([]);
});
