import { MULTIPLAYER_TABLES } from '@libs/game-matchmaking-shared-ts/multiplayer-tables';
import { CASE_NOW_MS } from '@libs/permissions-shared-ts/people';
import {
  mutationEnvFor,
  openConformanceDb,
} from '@libs/permissions-shared-ts/world';
import { PROFILE_TABLES } from '@libs/profile-shared-ts/tables';
import {
  type SpaceDeviceControl,
  SpaceDeviceControlAttr,
} from '@libs/spaces-shared-ts/space-device-control';
import { SPACES_TABLES } from '@libs/spaces-shared-ts/tables';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import {
  matchmakingActivePartitions,
  matchmakingMatched,
  matchmakingOwners,
  matchmakingRequests,
  matchmakingWaiting,
} from '@pkgs/matchmaking-sql-shared-ts/tables';
import { reconcileOutbox } from '@pkgs/outbox-shared-ts/reconcile';
import type { RoomServicePort } from '@pkgs/room-root-shared-ts/room-service';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { Mutation } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { MULTISEAT_GAMES, multiseatGame } from './multiseat-fixture';
import { seedMultiplayerGame } from './seed-multiplayer-game';

const billing = defineTable({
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

export const OLD_CONTROL = { clientId: 'phone', token: 'first' };
export const CURRENT_CONTROL = { clientId: 'tablet', token: 'transfer' };

async function readGame(db: SqlClient) {
  const rows = await db.query(
    sql<{
      revision: number;
      outcome: string;
      rematch_offer_by: string | null;
    }>`SELECT revision, outcome, rematch_offer_by FROM chess_multiplayer_games WHERE id = 'four-people'`
  );
  return rows[0];
}

export async function deviceControlFixture() {
  const db = await openConformanceDb([
    ...MULTIPLAYER_TABLES,
    ...SPACES_TABLES,
    ...PROFILE_TABLES,
    billing,
    matchmakingActivePartitions,
    matchmakingMatched,
    matchmakingOwners,
    matchmakingRequests,
    matchmakingWaiting,
  ]);
  const identity = mutationEnvFor('free account', CASE_NOW_MS);
  let control: SpaceDeviceControl = OLD_CONTROL;
  const reads: string[] = [];
  const rooms: RoomServicePort = {
    read: async (topic) => {
      reads.push(topic);
      return SpaceDeviceControlAttr.controls({ [identity.actorId]: control });
    },
    send: async () => ({ ok: true, state: {} }),
    setAvailability: async () => {},
    disconnect: async () => {},
    eraseIdentity: async () => {},
  };
  const env = { ...identity, turnGames: MULTISEAT_GAMES, rooms };
  await reconcileOutbox(db);
  await db.run(sql`INSERT INTO spaces (id, host_id, host_member_id)
    VALUES ('own-space', ${env.actorId}, ${env.actorId}),
      ('other-space', 'bob', 'bob')`);
  await seedMultiplayerGame(
    db,
    multiseatGame({
      white_id: env.actorId,
      turn: env.actorId,
      clock_at_ms: CASE_NOW_MS,
    })
  );
  await db.run(sql`INSERT INTO chess_multiplayer_players (id, owner_id, game_id)
    VALUES ('player', ${env.actorId}, 'four-people')`);
  return {
    db,
    env,
    reads,
    transfer: (next = CURRENT_CONTROL) => {
      control = next;
    },
    run: <A>(mutation: Mutation<A>, args: A) =>
      db.transaction((tx) => mutation.run({ tx, env }, args)),
    game: () => readGame(db),
  };
}
