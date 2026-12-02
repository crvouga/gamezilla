import { joinMultiplayerSpace } from '@libs/game-matchmaking-harness-ts/multiplayer-board';
import {
  givenGameSpace,
  openFindingAnOpponent,
  seekGameOpponent,
} from '@libs/game-matchmaking-harness-ts/opponent-seeking';
import { offeredMatchChoices } from '@libs/game-matchmaking-shared-ts/match-choice';
import { gameSystem } from '@libs/game-session-harness-ts/game-system';
import { signInWithGoogle } from '@libs/harness-ts/auth-actions';
import type { OpenHarness } from '@libs/harness-ts/open-harness';
import type { ProductExtra } from '@libs/harness-ts/ports';
import { defineRuntime } from '@pkgs/harness-root-shared-ts/define-runtime';
import { getSystemRegistry } from '@pkgs/harness-root-shared-ts/registry';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import { createTurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { SECRET_PICK_GAME } from './reference-game/secret-pick-game';

export const FANOUT_SYSTEM = gameSystem('matchmaking-fanout-cost', [
  SECRET_PICK_GAME,
]);
export const FANOUT_CONTROL = offeredMatchChoices(
  createTurnGames([SECRET_PICK_GAME.shared.registration])
).find(
  (choice) => choice.clock?.minutes === 5 && choice.clock.incrementSeconds === 0
)?.id;

export type Statement = {
  readonly text: string;
  readonly values: readonly unknown[];
};

const PRODUCT_EXTRA_KEYS = ['sql', 'ui', 'http', 'drainServerHttp'] as const;

function isProductExtra(value: unknown): value is ProductExtra {
  return (
    typeof value === 'object' &&
    value !== null &&
    PRODUCT_EXTRA_KEYS.every((key) => key in value)
  );
}

function productPortsOf(ports: unknown): ProductExtra {
  if (!isProductExtra(ports))
    throw new Error('the in-process product runtime has no product ports');
  return ports;
}

function observing(
  client: SqlClient,
  observe: (query: Sql<unknown>) => void,
  transaction: SqlClient['transaction']
): SqlClient {
  return {
    connect: () => client.connect(),
    disconnect: () => client.disconnect(),
    query: (query) => {
      observe(query);
      return client.query(query);
    },
    run: (query) => {
      observe(query);
      return client.run(query);
    },
    prepare: (query) => client.prepare(query),
    transaction,
  };
}

function observedTransaction(
  tx: SqlClient,
  observe: (query: Sql<unknown>) => void
): SqlClient {
  const client: SqlClient = observing(tx, observe, (fn) =>
    tx.transaction(() => fn(client))
  );
  return client;
}

function observedSql(
  db: SqlClient,
  observe: (query: Sql<unknown>) => void
): SqlClient {
  return observing(db, observe, (fn) =>
    db.transaction((tx) => fn(observedTransaction(tx, observe)))
  );
}

export function observedServerRuntime(observe: (query: Sql<unknown>) => void) {
  const runtime = getSystemRegistry(FANOUT_SYSTEM).runtimeEntries.find(
    (entry) => entry.name === 'in-process'
  );
  if (runtime === undefined) throw new Error('No in-process product runtime');
  return defineRuntime({
    name: 'observed-server-sql',
    create: async () =>
      (await runtime.create()).with((session) => {
        const extra = productPortsOf(session.ports);
        return {
          sql: {
            ...extra.sql,
            sqlClient: observedSql(extra.sql.sqlClient, observe),
          },
        };
      }),
  });
}

export async function prepareFanoutFind(s: OpenHarness): Promise<void> {
  if (FANOUT_CONTROL === undefined)
    throw new Error('No five-minute game clock');
  await s.apply(seekGameOpponent, 'alice', SECRET_PICK_GAME.shared.id, '5+0');
  await s.apply(signInWithGoogle, 'bob');
  await s.apply(givenGameSpace, 'bob');
  await s.apply(openFindingAnOpponent, 'bob', SECRET_PICK_GAME.shared.id);
  await s.apply(joinMultiplayerSpace, 'carol', 'alice');
  await s.apply(joinMultiplayerSpace, 'dave', 'bob');
  await s.read((world) => world.session.waitForIdle());
}
