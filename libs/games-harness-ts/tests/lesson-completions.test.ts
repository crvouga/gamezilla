import { expect, test } from 'bun:test';
import {
  completeGameLesson,
  type GameLessonCompletionRow,
  lessonCompletions,
  lessonCompletionTopic,
  myLessonCompletions,
} from '@libs/game-session-sub-shared-ts/lesson-completions';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import { bootMigratedHarnessSqlite } from '@pkgs/sql-client-root-harness-ts/boot-harness-sqlite';
import sql, { Sql } from '@pkgs/sql-root-shared-ts/sql';

async function openCompletionStore() {
  const { handle } = await bootMigratedHarnessSqlite({
    store: new ObjectStoreImplInMemory(),
    seedKey: 'lesson-completions-test',
    fingerprintSource: 'lesson-completions-v1',
    migrate: async ({ sqlClient }) => {
      await reconcileSqliteSchema(
        sqlClient,
        registerTables([lessonCompletions])
      );
    },
  });
  return handle;
}

test('lesson completions are tracked per user, survive idempotent retries, and restore cleanly after privacy erasure', async () => {
  const handle = await openCompletionStore();
  try {
    const db = {
      query: (query: Sql<unknown>) =>
        handle.sqlClient.query(
          new Sql<Record<string, unknown>>(query.strings, query.values)
        ),
    };
    const tx = {
      ...db,
      run: async (query: Sql<unknown>) => {
        await handle.sqlClient.run(query);
      },
    };
    let time = Date.parse('2026-12-05T12:00:00.000Z');
    const envFor = (actorId: string) => ({
      actorId,
      now: () => new Date((time += 1000)),
    });

    await completeGameLesson.run({ env: envFor('alice'), tx } as never, {
      game: 'chess',
      lesson: 'advance-a-pawn',
    });
    await completeGameLesson.run({ env: envFor('alice'), tx } as never, {
      game: 'chess',
      lesson: 'fork-two-pieces',
    });
    await completeGameLesson.run({ env: envFor('bob'), tx } as never, {
      game: 'hearts',
      lesson: 'dump-the-queen',
    });

    // Idempotent second completion for Alice updates timestamp without duplicating rows
    await completeGameLesson.run({ env: envFor('alice'), tx } as never, {
      game: 'chess',
      lesson: 'advance-a-pawn',
    });

    const aliceRows = (
      await myLessonCompletions.run({ env: envFor('alice'), db } as never, {})
    )['game_lesson_completions'] as readonly GameLessonCompletionRow[];
    expect(
      aliceRows.map((row) => `${row.game_id}:${row.lesson_id}`).sort()
    ).toEqual(['chess:advance-a-pawn', 'chess:fork-two-pieces']);
    expect(
      aliceRows.every(
        (row) => row.owner_id === 'alice' && row.deleted_at === null
      )
    ).toBe(true);

    const bobRows = (
      await myLessonCompletions.run({ env: envFor('bob'), db } as never, {})
    )['game_lesson_completions'] as readonly GameLessonCompletionRow[];
    expect(bobRows.map((row) => `${row.game_id}:${row.lesson_id}`)).toEqual([
      'hearts:dump-the-queen',
    ]);

    // Soft-delete (account privacy erase) and re-complete restores deleted_at to null
    await tx.run(
      sql`UPDATE game_lesson_completions SET deleted_at = ${'2026-12-05T12:05:00.000Z'} WHERE owner_id = ${'alice'} AND deleted_at IS NULL`
    );
    const activeAfterErase =
      await handle.sqlClient.query<GameLessonCompletionRow>(
        sql`SELECT * FROM game_lesson_completions WHERE owner_id = ${'alice'} AND deleted_at IS NULL`
      );
    expect(activeAfterErase).toHaveLength(0);

    await completeGameLesson.run({ env: envFor('alice'), tx } as never, {
      game: 'chess',
      lesson: 'advance-a-pawn',
    });
    const activeAfterRecomplete =
      await handle.sqlClient.query<GameLessonCompletionRow>(
        sql`SELECT * FROM game_lesson_completions WHERE owner_id = ${'alice'} AND deleted_at IS NULL`
      );
    expect(activeAfterRecomplete.map((row) => row.lesson_id)).toEqual([
      'advance-a-pawn',
    ]);

    // Sync topic scopes rows strictly to owner
    expect(
      lessonCompletionTopic.topics({ owner_id: 'alice' }, {
        actorId: 'bob',
      } as never)
    ).toEqual(['user:alice']);
  } finally {
    await handle.stop();
  }
});
