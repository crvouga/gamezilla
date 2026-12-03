import { drainAndNotifyOutbox } from '@libs/app-root-server-ts/outbox-drain';
import { MultiplayerGameChanged } from '@libs/game-matchmaking-shared-ts/match-room';
import { MultiplayerNoticesDue } from '@libs/game-matchmaking-shared-ts/multiplayer-notices';
import type { ProductHarness } from '@libs/harness-ts/harness';
import type { PlayerIdentity } from '@libs/harness-ts/identity';
import {
  accountPlayer,
  playerIdentityOf,
  playerMutationEnv,
} from '@libs/harness-ts/identity';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { join } from '@pkgs/sql-root-shared-ts/sql';
import { notifyChannels } from '@pkgs/sync-engine-server-ts/notify-channels';
import type { MutationEnv } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { wrapMutationDb } from '@pkgs/sync-engine-shared-ts/wrap-mutation-db';

export async function multiplayerFixture(
  s: ProductHarness,
  actor: string,
  run: (tx: SqlTx, env: MutationEnv) => Promise<readonly string[]>
): Promise<void> {
  const owner = await playerIdentityOf(s, actor);
  if (owner === null) throw new Error(`Missing ${actor}'s identity`);
  await multiplayerTransaction(s, owner, run);
}

function gamePlayers(
  images: Readonly<Record<string, readonly Record<string, unknown>[]>>
): string[] {
  return (images['chess_multiplayer_games'] ?? []).flatMap((row) =>
    [row['white_id'], row['black_id'], row['red_id'], row['blue_id']].filter(
      (id): id is string => typeof id === 'string' && id.length > 0
    )
  );
}

const DELIVERED_AT_ONCE = [
  MultiplayerGameChanged.type,
  MultiplayerNoticesDue.type,
] as const;

export async function multiplayerTransaction(
  s: ProductHarness,
  owner: string | PlayerIdentity,
  run: (tx: SqlTx, env: MutationEnv) => Promise<readonly string[]>
): Promise<void> {
  const base = playerMutationEnv(
    typeof owner === 'string' ? accountPlayer(owner) : owner,
    s.harness.server
  );
  const env = {
    ...base,
    serverNow: base.now,
    turnGames: s.harness.composition.app.turnGames,
  };
  let tables: readonly string[] = [];
  const owners = await s.harness.serverSql.sqlClient.transaction(async (tx) => {
    const wrapped = wrapMutationDb(tx, env);
    const affected = await run(wrapped.tx, env);
    const capture = wrapped.getCapture();
    tables = capture.tables;
    return [...new Set([...affected, ...gamePlayers(capture.images)])];
  });
  const pubsub = s.harness.server.events;
  if (pubsub === null)
    throw new Error('Multiplayer fixture requires the composed pubsub');
  const matchEvents = await s.harness.serverSql.sqlClient.query(
    sql<{
      id: string;
    }>`SELECT id FROM outbox_events WHERE type IN (${join([...DELIVERED_AT_ONCE])}) AND deleted_at IS NULL`
  );
  if (matchEvents.length > 0)
    await drainAndNotifyOutbox({
      db: s.harness.serverSql.sqlClient,
      clock: s.harness.clock,
      createId: s.session.ports.createId,
      pubsub,
      objectStore: s.harness.server.blob,
      consumerRegistry: s.harness.outboxConsumers(),
      eventIds: matchEvents.map((event) => event.id),
    });
  await notifyChannels({
    pubsub,
    sql: s.harness.serverSql.sqlClient,
    tables,
    topics: owners.map((id) => `user:${id}`),
    label: 'multiplayer-fixture',
    now: s.harness.clock.now,
  });
}
