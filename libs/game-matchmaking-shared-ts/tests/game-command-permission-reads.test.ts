import { describe, expect, test } from 'bun:test';
import { MULTIPLAYER_TABLES } from '@libs/game-matchmaking-shared-ts/multiplayer-tables';
import { playMultiplayerMoveMutation } from '@libs/game-matchmaking-shared-ts/play-multiplayer-move-mutation';
import { CASE_NOW_MS } from '@libs/permissions-shared-ts/people';
import {
  mutationEnvFor,
  openConformanceDb,
} from '@libs/permissions-shared-ts/world';
import { SPACES_TABLES } from '@libs/spaces-shared-ts/tables';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { MutationDb } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { MULTISEAT_GAMES } from './multiseat-fixture';

const billingSubscriptions = defineTable({
  domain: 'billing',
  name: 'billing_subscriptions',
  columns: {
    account_id: 'text',
    status: 'text',
    current_period_end: 'timestamp',
    cancel_at_period_end: 'boolean',
    confirmed_at: 'timestamp',
  },
});

async function openMoveFixture() {
  const db = await openConformanceDb([
    ...SPACES_TABLES,
    ...MULTIPLAYER_TABLES,
    billingSubscriptions,
  ]);
  const { serverNow: _ignored, ...identity } = mutationEnvFor(
    'free account',
    CASE_NOW_MS
  );
  const nowIso = identity.now().toISOString();
  await db.run(sql`
    INSERT INTO spaces (
      id, host_id, host_member_id, host_account_id,
      created_at, updated_at, deleted_at, ended_at
    ) VALUES (
      ${'space-1'}, ${identity.actorId}, ${identity.actorId}, ${identity.accountId},
      ${nowIso}, ${nowIso}, ${null}, ${null}
    )
  `);
  await db.run(sql`
    INSERT INTO chess_multiplayer_games (
      id, white_id, black_id, outcome,
      created_at, updated_at, deleted_at
    ) VALUES (
      ${'game-1'}, ${identity.actorId}, ${'bob'}, ${'ongoing'},
      ${nowIso}, ${nowIso}, ${null}
    )
  `);
  await db.run(sql`
    INSERT INTO chess_multiplayer_players (
      id, game_id, owner_id, created_at, updated_at, deleted_at
    ) VALUES (
      ${'player-1'}, ${'game-1'}, ${identity.actorId},
      ${nowIso}, ${nowIso}, ${null}
    )
  `);
  return { db, env: { ...identity, turnGames: MULTISEAT_GAMES } };
}

describe('runGameCommand local-write permission query budget', () => {
  test('client-side multiplayer move reads permission access tables once instead of twice', async () => {
    const { db, env } = await openMoveFixture();
    try {
      const queries: string[] = [];
      const tx: MutationDb = {
        query: (q) => {
          queries.push(q.sql);
          return db.query(q);
        },
        run: (q) => {
          queries.push(q.sql);
          return db.run(q);
        },
      };
      await playMultiplayerMoveMutation.run(
        { tx, env },
        {
          spaceId: 'space-1',
          gameId: 'game-1',
          requestId: 'req-1',
          revision: 0,
          uci: 'e2e4',
        }
      );
      expect(
        queries.filter((text) => text.includes('client_config'))
      ).toHaveLength(1);
      expect(
        queries.filter((text) => text.includes('billing_subscriptions'))
      ).toHaveLength(1);
    } finally {
      await db.disconnect();
    }
  });
});
