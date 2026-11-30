/**
 * Loading the puzzle catalogue from a game's file, below the loader's
 * screens: the people who manage puzzles, the worker taking the next part
 * (or failing on one), the saved file a scenario starts from and what the
 * catalogue then holds. Any game offering a catalogue file
 * (`PuzzlesCapability.source`) in the world `s` runs.
 */

import { drainAndNotifyOutbox } from '@libs/app-root-server-ts/outbox-drain';
import {
  CATALOGUE_SOURCES_ROUTE,
  catalogueSourcePartKey,
  savedCatalogueSourceKey,
} from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load';
import { PUZZLE_CATALOGUE_SUB } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load-sub';
import { catalogueCsvParts } from '@libs/game-puzzle-client-ts/catalogue-csv-parts';
import { createCatalogueLoadConsumer } from '@libs/game-puzzle-server-ts/catalogue-load-consumer';
import { GAME_PUZZLE_SUB } from '@libs/game-puzzle-shared-ts/sub';
import { scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { accountIdOf } from '@libs/harness-ts/identity';
import { permissionPolicyForAdmins } from '@libs/permissions-shared-ts/permission-policy';
import { readUtf8, writeUtf8 } from '@pkgs/object-store-root-shared-ts/helpers';
import { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { notifyChannels } from '@pkgs/sync-engine-server-ts/notify-channels';
import type { PuzzleCatalogueSource } from '@pkgs/turn-game-shared-ts/game-puzzles';
import { harnessTurnGames } from './harness-game-of';

const teams = new WeakMap<ProductHarness, readonly string[]>();

/** The people a scenario put on the team in the world `s` runs. */
export function puzzleTeamOf(s: ProductHarness): readonly string[] {
  return teams.get(s) ?? [];
}

/** `actor` manages puzzles: an administrator, as the policy names them. */
export const joinPuzzleTeam = scenarioAction({
  name: 'joinPuzzleTeam',
  act: async (s, actor: string) => {
    const accountId = await accountIdOf(s, actor);
    if (accountId === null) throw new Error('Puzzle manager needs an account');
    teams.set(s, [...puzzleTeamOf(s), actor]);
    const server = s.harness.serverIds()[0] ?? '';
    await s.harness.setAdminAccounts([
      ...(s.harness.serverEnv(server)?.adminAccountIds ?? []),
      accountId,
    ]);
    const roster = s.harness.serverEnv(server)?.adminAccountIds ?? [];
    await s.harness.serverSql.sqlClient.run(
      sql`UPDATE client_config SET value = ${JSON.stringify(permissionPolicyForAdmins(roster))} WHERE id = 'permission_policy'`
    );
    if (s.harness.server.events)
      await notifyChannels({
        pubsub: s.harness.server.events,
        sql: s.harness.serverSql.sqlClient,
        topics: ['system:client_config'],
        label: 'harness-puzzle-team',
        now: s.harness.clock.now,
      });
  },
});

type AddingLoad = {
  readonly source_etag: string;
  readonly object_key: string;
  readonly completed_chunks: number;
};

async function addingLoad(s: ProductHarness): Promise<AddingLoad | undefined> {
  return (
    await s.harness.serverSql.sqlClient.query(
      sql<AddingLoad>`SELECT source_etag, object_key, completed_chunks FROM chess_puzzle_load WHERE status = 'adding'`
    )
  )[0];
}

/** The worker loads the next part of the load that is adding, if one is. */
export const advanceCatalogueLoad = scenarioAction({
  name: 'advanceCatalogueLoad',
  act: async (s) => {
    const job = await addingLoad(s);
    if (!job) return;
    const registry = new OutboxConsumerRegistry();
    registry.register(createCatalogueLoadConsumer(harnessTurnGames(s)));
    await drainAndNotifyOutbox({
      db: s.harness.serverSql.sqlClient,
      clock: s.harness.clock,
      createId: s.harness.server.createId,
      pubsub: s.harness.server.events,
      objectStore: s.harness.server.blob,
      consumerRegistry: registry,
      topicMap: {
        ...GAME_PUZZLE_SUB.topicMap,
        ...PUZZLE_CATALOGUE_SUB.topicMap,
      },
      eventIds: [
        `puzzle-import:${job.source_etag}:${String(job.completed_chunks)}`,
      ],
      maxPasses: 1,
      limit: 1,
    });
  },
});

/** The worker loads a file of two parts to the end. */
export const finishCatalogueLoad = scenarioAction({
  name: 'finishCatalogueLoad',
  act: async (s) => {
    await Promise.resolve(advanceCatalogueLoad.act(s));
    await Promise.resolve(advanceCatalogueLoad.act(s));
  },
});

/**
 * The next part is briefly unavailable as the worker reaches it: the load
 * fails, then the same saved bytes are there for a later load.
 */
export const failCatalogueLoad = scenarioAction({
  name: 'failCatalogueLoad',
  act: async (s) => {
    const job = await addingLoad(s);
    if (!job) throw new Error('No load to interrupt');
    const key = `${job.object_key.slice(0, job.object_key.lastIndexOf('/') + 1)}${String(job.completed_chunks)}.csv`;
    const part = await readUtf8(s.harness.server.blob, key);
    await s.harness.server.blob.delete(key);
    try {
      await Promise.resolve(advanceCatalogueLoad.act(s));
    } finally {
      if (part !== null)
        await writeUtf8(s.harness.server.blob, key, part, 'text/csv');
    }
  },
});

/** The puzzles the catalogue holds, every game's. */
export async function readCataloguePool(s: ProductHarness): Promise<number> {
  const rows = await s.harness.serverSql.sqlClient.query(
    sql<{
      count: number;
    }>`SELECT count(*) AS count FROM chess_puzzles WHERE deleted_at IS NULL`
  );
  return Number(rows[0]?.count ?? 0);
}

/**
 * Fixture input, not a second implementation of saving: `text` as the
 * saved file `source` names, in the parts an upload would have sent.
 */
export async function seedSavedCatalogueFile(
  s: ProductHarness,
  source: PuzzleCatalogueSource,
  file: {
    readonly id: string;
    readonly filename: string;
    readonly text: string;
  }
): Promise<void> {
  let chunks = 0;
  for await (const part of catalogueCsvParts(
    new Blob([file.text]).stream(),
    source
  )) {
    await writeUtf8(
      s.harness.server.blob,
      catalogueSourcePartKey(source.key, file.id, chunks++),
      part.csv,
      'text/csv'
    );
  }
  await writeUtf8(
    s.harness.server.blob,
    savedCatalogueSourceKey(source.key),
    JSON.stringify({ id: file.id, filename: file.filename, chunks }),
    'application/json'
  );
}

/** No environment has saved `source`'s file yet. */
export async function forgetSavedCatalogueFile(
  s: ProductHarness,
  source: Pick<PuzzleCatalogueSource, 'key'>
): Promise<void> {
  await s.harness.server.blob.delete(savedCatalogueSourceKey(source.key));
}

/** The request a device makes for `source`'s saved file (a check, a save). */
export function catalogueSourceRequestPath(
  source: Pick<PuzzleCatalogueSource, 'key'>
): string {
  return `/api${CATALOGUE_SOURCES_ROUTE}/${source.key}`;
}
