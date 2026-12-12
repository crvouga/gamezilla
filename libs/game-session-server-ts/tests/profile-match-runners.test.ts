import { expect, test } from 'bun:test';
import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import { MULTIPLAYER_TABLES } from '@libs/game-matchmaking-shared-ts/multiplayer-tables';
import { profileMatchRunners } from '@libs/game-session-server-ts/profile-match-runners';
import { openConformanceDb } from '@libs/permissions-shared-ts/world';
import { PROFILE_TABLES } from '@libs/profile-shared-ts/tables';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { Sql } from '@pkgs/sql-root-shared-ts/sql';
import type { QueryCtx } from '@pkgs/sync-engine-shared-ts/queries-types';
import type { ComputedResult } from '@pkgs/sync-engine-shared-ts/result-query';
import { isComputedResult } from '@pkgs/sync-engine-shared-ts/result-query';
import {
  createTurnGames,
  type GameRules,
  type RegisteredGame,
} from '@pkgs/turn-game-shared-ts/game-rules';

const chessRules = {
  id: 'game-a',
  recognizes: (fen: string) => fen === 'game-a-fen',
  initial: () => 'game-a-fen',
  play: () => null,
  replay: () => '',
  legal: () => [],
  canWin: () => false,
  moves: () => [],
} satisfies GameRules;
const chess = {
  rules: chessRules,
  unprefixedNamespace: true,
  capabilities: {
    matchmaking: {
      namespace: '',
      clockChoices: true,
      notice: {
        side: () => '',
        ending: () => undefined,
        timeoutDraw: () => '',
      },
    },
    history: { record: () => '' },
  },
} satisfies RegisteredGame;
const rules = createTurnGames([chess]);

function plain<R>(output: R | ComputedResult<R>): R {
  return isComputedResult(output) ? output.value : output;
}

function rowStatement(statement: Sql<unknown>): Sql<Record<string, unknown>> {
  return new Sql<Record<string, unknown>>(statement.strings, statement.values);
}

function ctxFor(db: SqlClient, actorId: string): QueryCtx {
  return {
    db: { query: (statement) => db.query(rowStatement(statement)) },
    env: {
      actorId,
      deviceId: 'device',
      accountId: actorId,
      isAnon: false,
      now: () => new Date(0),
    },
  };
}

async function seed(db: SqlClient) {
  await db.run(sql`INSERT INTO chess_multiplayer_games
    (id, created_at, fen, time_control, white_id, black_id, red_id, blue_id, outcome, deleted_at)
    VALUES
    ('white-win', '2026-10-21', 'game-a-fen', '5+0', 'me', 'b', NULL, NULL, 'white', NULL),
    ('black-draw', '2026-10-22', 'game-a-fen', NULL, 'a', 'me', NULL, NULL, 'draw', NULL),
    ('red-win', '2026-10-23', 'other', NULL, 'a', 'b', 'me', 'd', 'red', NULL),
    ('blue-loss', '2026-10-23', 'game-a-fen', '5+0', 'a', 'b', 'c', 'me', 'black', NULL),
    ('watched', '2026-10-24', 'game-a-fen', '5+0', 'a', 'b', 'c', 'd', 'red', NULL),
    ('aborted', '2026-10-25', 'game-a-fen', '5+0', 'me', 'b', NULL, NULL, 'aborted', NULL),
    ('unfinished', '2026-10-26', 'game-a-fen', '5+0', 'me', 'b', NULL, NULL, 'ongoing', NULL),
    ('removed', '2026-10-27', 'game-a-fen', '5+0', 'me', 'b', NULL, NULL, 'white', '2026-10-28')`);
}

async function open() {
  const db = await openConformanceDb([
    ...MULTIPLAYER_TABLES,
    ...PROFILE_TABLES,
    ...BILLING_TABLES,
  ]);
  await seed(db);
  const [record, activity, leaderboard] = profileMatchRunners(rules);
  return { db, record, activity, leaderboard };
}

test('the record counts every occupied seat once and excludes watched, unfinished, aborted and deleted games', async () => {
  const { db, record } = await open();
  try {
    expect(await record.run(ctxFor(db, 'me'), { userId: 'me' })).toEqual({
      finished: 4,
      won: 2,
      drawn: 1,
    });
    expect(await record.run(ctxFor(db, 'new'), { userId: 'new' })).toEqual({
      finished: 0,
      won: 0,
      drawn: 0,
    });
  } finally {
    await db.disconnect();
  }
});

test('activity lists the latest finishes, newest first with stable ties, mapped to a game when one is recognized', async () => {
  const { db, activity } = await open();
  try {
    const result = await activity.run(ctxFor(db, 'me'), { userId: 'me' });
    expect(result).toEqual({
      recent: [
        {
          id: 'blue-loss',
          gameId: 'game-a',
          result: 'lost',
          startedAt: expect.any(String),
        },
        {
          id: 'red-win',
          gameId: null,
          result: 'won',
          startedAt: expect.any(String),
        },
        {
          id: 'black-draw',
          gameId: 'game-a',
          result: 'draw',
          startedAt: expect.any(String),
        },
        {
          id: 'white-win',
          gameId: 'game-a',
          result: 'won',
          startedAt: expect.any(String),
        },
      ],
    });
  } finally {
    await db.disconnect();
  }
});

test('the leaderboard ranks everyone the viewer played and is empty for a newcomer', async () => {
  const { db, leaderboard } = await open();
  try {
    const mine = plain(
      await leaderboard.run(ctxFor(db, 'me'), { userId: 'me' })
    );
    expect(mine.overall.entries[0]).toEqual({
      person: 'me',
      wins: 2,
      games: 4,
      rank: 1,
    });
    expect(mine.overall.total).toBe(mine.overall.entries.length);
    const none = plain(
      await leaderboard.run(ctxFor(db, 'new'), { userId: 'new' })
    );
    expect(none).toEqual({ overall: { entries: [], total: 0 }, games: [] });
  } finally {
    await db.disconnect();
  }
});

test('a stranger cannot read a record its owner keeps to themself', async () => {
  const { db, record } = await open();
  try {
    await db.run(sql`INSERT INTO profile_privacy_settings (
      id, owner_id, account_private, profile_visibility, activity_visibility,
      friends_visibility, matches_visibility, stats_visibility,
      presence_visibility, friend_requests_policy, space_invites_policy,
      created_at, updated_at, deleted_at
    ) VALUES (
      'privacy:me', 'me', ${false}, 'everyone', 'everyone', 'everyone',
      'everyone', 'nobody', 'everyone', 'everyone', 'everyone',
      '2026-10-01', '2026-10-01', NULL
    )`);
    expect(
      await record.authorize?.(ctxFor(db, 'stranger'), { userId: 'me' })
    ).toBe(false);
    expect(await record.authorize?.(ctxFor(db, 'me'), { userId: 'me' })).toBe(
      true
    );
  } finally {
    await db.disconnect();
  }
});
