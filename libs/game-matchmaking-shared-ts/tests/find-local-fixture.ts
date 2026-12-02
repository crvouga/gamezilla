import { findOpponentMutation } from '@libs/game-matchmaking-shared-ts/find-opponent-mutation';
import { MULTIPLAYER_TABLES } from '@libs/game-matchmaking-shared-ts/multiplayer-tables';
import { CASE_NOW_MS } from '@libs/permissions-shared-ts/people';
import {
  mutationEnvFor,
  openConformanceDb,
} from '@libs/permissions-shared-ts/world';
import { PROFILE_TABLES } from '@libs/profile-shared-ts/tables';
import { spaceUserEntityId } from '@libs/spaces-shared-ts/participation-ids';
import { SPACES_TABLES } from '@libs/spaces-shared-ts/tables';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import {
  matchmakingActivePartitions,
  matchmakingOwners,
  matchmakingRequests,
  matchmakingWaiting,
} from '@pkgs/matchmaking-sql-shared-ts/tables';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  type MutationEnv,
  MutationError,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import { MULTISEAT_GAMES } from './multiseat-fixture';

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

export type FindLocalCase = {
  readonly presence: 'host' | 'guest' | 'absent';
  readonly waiting?: boolean;
  readonly unfinished?: boolean;
  readonly control?: string;
  readonly authoritativeWaiting?: boolean;
};

async function seedFindState(
  db: SqlClient,
  actorId: string,
  input: FindLocalCase
): Promise<void> {
  const host = input.presence === 'host' ? actorId : 'other-owner';
  await db.run(
    sql`INSERT INTO spaces (id, host_id, host_member_id) VALUES ('space', ${host}, ${host})`
  );
  if (input.presence === 'guest')
    await db.run(sql`INSERT INTO spaces_users (id, space_id, user_id, joined)
      VALUES (${spaceUserEntityId('space', actorId)}, 'space', ${actorId}, ${true})`);
  if (input.waiting)
    await db.run(sql`INSERT INTO chess_opponent_searches (id, owner_id, standing)
      VALUES ('waiting', ${actorId}, 'waiting')`);
  if (input.unfinished)
    await db.run(sql`INSERT INTO chess_multiplayer_games (id, white_id, black_id, outcome)
      VALUES ('unfinished', ${actorId}, 'opponent', 'ongoing')`);
  if (input.authoritativeWaiting) {
    await db.run(sql`INSERT INTO matchmaking_owners (id, current_id, available)
      VALUES (${actorId}, 'accepted-search', ${true})`);
    await db.run(sql`INSERT INTO matchmaking_waiting (id, owner_id)
      VALUES ('accepted-search', ${actorId})`);
  }
}

async function runFind(
  db: SqlClient,
  env: MutationEnv,
  statements: string[],
  control: string | undefined
): Promise<string | null> {
  try {
    await db.transaction(async (tx) =>
      findOpponentMutation.run(
        {
          env,
          tx: {
            query: async (query) => {
              statements.push(query.sql);
              return tx.query(query);
            },
            run: async (query) => {
              statements.push(query.sql);
              return tx.run(query);
            },
          },
        },
        {
          spaceId: 'space',
          requestId: 'literal-find',
          timeControl: control ?? 'four-seat-reference/5+0',
        }
      )
    );
    return null;
  } catch (error) {
    if (!(error instanceof MutationError)) throw error;
    return error.code;
  }
}

export async function localFind(input: FindLocalCase) {
  const db = await openConformanceDb([
    ...MULTIPLAYER_TABLES,
    ...SPACES_TABLES,
    ...PROFILE_TABLES,
    billing,
    matchmakingActivePartitions,
    matchmakingOwners,
    matchmakingRequests,
    matchmakingWaiting,
  ]);
  const { serverNow: _serverNow, ...identity } = mutationEnvFor(
    'free account',
    CASE_NOW_MS
  );
  const env: MutationEnv = {
    ...identity,
    turnGames: MULTISEAT_GAMES,
    ...(input.authoritativeWaiting ? { serverNow: _serverNow } : {}),
  };
  const statements: string[] = [];
  try {
    await seedFindState(db, env.actorId, input);
    const code = await runFind(db, env, statements, input.control);
    return { code, statements };
  } finally {
    await db.disconnect();
  }
}
