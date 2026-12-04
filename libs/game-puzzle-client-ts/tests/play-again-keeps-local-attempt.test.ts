import { expect, test } from 'bun:test';
import { changePuzzleAttemptMutation } from '@libs/game-puzzle-shared-ts/change-attempt-mutation';
import { choosePuzzleContinuationMutation } from '@libs/game-puzzle-shared-ts/choose-attempt-position-mutation';
import { CONTENT_TABLES } from '@libs/game-puzzle-shared-ts/content-tables';
import { ratePuzzleAttemptMutation } from '@libs/game-puzzle-shared-ts/rate-puzzle-attempt-mutation';
import { restartPuzzleAttemptMutation } from '@libs/game-puzzle-shared-ts/restart-attempt-mutation';
import { startPuzzleAttemptMutation } from '@libs/game-puzzle-shared-ts/start-attempt-mutation';
import { startPuzzlePlaytestMutation } from '@libs/game-puzzle-shared-ts/start-playtest-mutation';
import { uniqueTables } from '@libs/permissions-shared-ts/world';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { ensureFrameworkSchema } from '@pkgs/sync-engine-client-ts/local-schema';
import {
  MutationUploadQueue,
  retainsLocalRowsOnRejection,
} from '@pkgs/sync-engine-client-ts/mutation-upload-queue';
import { healOptimisticPeerOrphans } from '@pkgs/sync-engine-client-ts/optimistic-peer-rows';
import { createTableChangeBus } from '@pkgs/sync-engine-client-ts/table-change-bus';
import { createPuzzleContentCatalog } from '@pkgs/turn-game-shared-ts/puzzle-content-catalog';

const CLIENT = 'phone';
const AT = '2026-12-03T23:03:45.716Z';

function keptAttemptMutations() {
  const catalog = createPuzzleContentCatalog([]);
  return [
    restartPuzzleAttemptMutation(catalog),
    startPuzzleAttemptMutation(catalog),
    startPuzzlePlaytestMutation(catalog),
    changePuzzleAttemptMutation(catalog),
    choosePuzzleContinuationMutation,
  ];
}

// regression: play-again-removes-fresh-attempt
test('a refused restart leaves the new attempt after the server omits it', async () => {
  const kept = keptAttemptMutations();
  expect(kept.map((mutation) => mutation.retainRowsOnRejection)).toEqual([
    true,
    true,
    true,
    true,
    true,
  ]);
  const restart = kept.find(
    (mutation) => mutation.name === 'restartPuzzleAttempt'
  );

  const db = SqlClientImplMockingbirdSqlite.open();
  await db.connect();
  await ensureFrameworkSchema(db);
  await reconcileSqliteSchema(
    db,
    registerTables(uniqueTables([...CONTENT_TABLES]))
  );
  const insertAttempt = (id: string) =>
    db.run(sql`
      INSERT INTO puzzle_content_attempts (
        id, owner_id, puzzle_id, source_id, game_id, mode, pack_revision_id,
        current_position_id, activity_order, rules_version,
        created_at, updated_at, deleted_at
      ) VALUES (
        ${id}, ${'alice'}, ${'puzzle'}, ${'edition'}, ${'numberlink'},
        ${'ordinary'}, ${null}, ${`${id}-position`}, ${1}, ${1},
        ${AT}, ${AT}, ${null}
      )
    `);
  const insertMarker = (attemptId: string, mutationId: string) =>
    db.run(sql`
      INSERT INTO sync_engine_optimistic_peer_rows (
        id, table_name, row_id, mutation_id, created_at, updated_at, deleted_at
      ) VALUES (
        ${`marker-${mutationId}`}, ${'puzzle_content_attempts'}, ${attemptId},
        ${mutationId}, ${AT}, ${AT}, ${null}
      )
    `);
  const insertMutation = (id: string, name: string, seq: number) =>
    db.run(sql`
      INSERT INTO sync_engine_mutations (
        id, name, args, client_id, seq, created_at, updated_at, deleted_at
      ) VALUES (
        ${id}, ${name}, ${'{}'}, ${CLIENT}, ${seq}, ${AT}, ${AT}, ${null}
      )
    `);
  await insertAttempt('fresh-attempt');
  await insertAttempt('other-attempt');
  await insertMutation('restart-1', 'restartPuzzleAttempt', 1);
  await insertMutation('rate-1', ratePuzzleAttemptMutation.name, 2);
  await insertMarker('fresh-attempt', 'restart-1');
  await insertMarker('other-attempt', 'rate-1');

  const { clock, timers } = createHarnessClock({ startMs: 1_000 });
  const queue = new MutationUploadQueue({
    db,
    bus: createTableChangeBus(),
    clientId: () => CLIENT,
    timers,
    now: clock.now,
    onError: () => undefined,
    retainsLocalRows: (name) =>
      retainsLocalRowsOnRejection(name === restart?.name ? restart : undefined),
    postBatch: async (rows) => ({
      ok: true,
      serverTimeMs: clock.now(),
      ackSeq: rows.at(-1)?.seq ?? 0,
      verdicts: rows.map((row) => ({
        mutationId: row.id,
        status: 'rejected' as const,
        code: 'PUZZLE_ATTEMPT_UNAVAILABLE',
        message: 'Open one of your saved puzzle attempts.',
      })),
    }),
  });
  queue.start();
  try {
    for (let step = 0; step < 40; step += 1) {
      const pending = await db.query(
        sql<{ n: number }>`
          SELECT COUNT(*) AS n FROM sync_engine_mutations WHERE deleted_at IS NULL
        `
      );
      if (Number(pending[0]?.n ?? 0) === 0) break;
      for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
      clock.advance(50);
    }
    await healOptimisticPeerOrphans(
      db,
      {
        puzzle_content_attempts: [],
        puzzle_content_positions: [],
        puzzle_content_completions: [],
        puzzle_content_revisions: [],
        puzzle_content_drafts: [],
      },
      AT
    );
    expect(
      await db.query(
        sql<{ id: string }>`
          SELECT id FROM puzzle_content_attempts
          WHERE deleted_at IS NULL
          ORDER BY id
        `
      )
    ).toEqual([{ id: 'fresh-attempt' }]);
  } finally {
    await queue.stop();
    await db.disconnect();
  }
});
