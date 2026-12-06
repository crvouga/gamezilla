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

type CompletionStore = Awaited<ReturnType<typeof openCompletionStore>>;

function tickingNow() {
  let time = Date.parse('2026-12-05T12:00:00.000Z');
  return () => new Date((time += 1000));
}

function completionEnv(actorId: string, now: () => Date) {
  return {
    actorId,
    deviceId: actorId,
    accountId: null,
    isAnon: false,
    now,
    createId: () => `${actorId}:lesson`,
  };
}

function lessonDb(handle: CompletionStore) {
  return {
    query: (statement: Sql<unknown>) =>
      handle.sqlClient.query(
        new Sql<Record<string, unknown>>(statement.strings, statement.values)
      ),
  };
}

function lessonTx(handle: CompletionStore) {
  return handle.sqlClient;
}

async function finishLesson(
  handle: CompletionStore,
  env: ReturnType<typeof completionEnv>,
  game: string,
  lesson: string
) {
  await completeGameLesson.run({ env, tx: lessonTx(handle) }, { game, lesson });
}

function completionPairs(rows: readonly Record<string, unknown>[]): string[] {
  return rows.map((row) => {
    const game = row['game_id'];
    const lesson = row['lesson_id'];
    if (typeof game !== 'string' || typeof lesson !== 'string')
      throw new Error('lesson completion is missing its game or lesson');
    return `${game}:${lesson}`;
  });
}

async function savedLessons(
  handle: CompletionStore,
  now: () => Date,
  actorId: string
) {
  const result = await myLessonCompletions.run(
    { env: completionEnv(actorId, now), db: lessonDb(handle) },
    {}
  );
  return result['game_lesson_completions'] ?? [];
}

async function recordSampleCompletions(
  handle: CompletionStore,
  now: () => Date
) {
  const alice = completionEnv('alice', now);
  const bob = completionEnv('bob', now);
  await finishLesson(handle, alice, 'chess', 'advance-a-pawn');
  await finishLesson(handle, alice, 'chess', 'fork-two-pieces');
  await finishLesson(handle, bob, 'hearts', 'dump-the-queen');
  await finishLesson(handle, alice, 'chess', 'advance-a-pawn');
}

async function expectOwnersStaySeparate(
  handle: CompletionStore,
  now: () => Date
) {
  const aliceRows = await savedLessons(handle, now, 'alice');
  expect(completionPairs(aliceRows).sort()).toEqual([
    'chess:advance-a-pawn',
    'chess:fork-two-pieces',
  ]);
  expect(
    aliceRows.every(
      (row) => row['owner_id'] === 'alice' && row['deleted_at'] === null
    )
  ).toBe(true);
  const bobRows = await savedLessons(handle, now, 'bob');
  expect(completionPairs(bobRows)).toEqual(['hearts:dump-the-queen']);
}

async function activeLessons(handle: CompletionStore, ownerId: string) {
  return handle.sqlClient.query<GameLessonCompletionRow>(
    sql`SELECT * FROM game_lesson_completions WHERE owner_id = ${ownerId} AND deleted_at IS NULL`
  );
}

async function expectEraseThenRestore(
  handle: CompletionStore,
  now: () => Date
) {
  await handle.sqlClient.run(
    sql`UPDATE game_lesson_completions SET deleted_at = ${'2026-12-05T12:05:00.000Z'} WHERE owner_id = ${'alice'} AND deleted_at IS NULL`
  );
  expect(await activeLessons(handle, 'alice')).toHaveLength(0);
  await finishLesson(
    handle,
    completionEnv('alice', now),
    'chess',
    'advance-a-pawn'
  );
  expect(
    (await activeLessons(handle, 'alice')).map((row) => row.lesson_id)
  ).toEqual(['advance-a-pawn']);
}

test('lesson completions are tracked per user, survive idempotent retries, and restore cleanly after privacy erasure', async () => {
  const handle = await openCompletionStore();
  const now = tickingNow();
  try {
    await recordSampleCompletions(handle, now);
    await expectOwnersStaySeparate(handle, now);
    await expectEraseThenRestore(handle, now);
    expect(
      lessonCompletionTopic.topics(
        { owner_id: 'alice' },
        {
          actorId: 'bob',
          deviceId: 'bob',
          accountId: null,
          isAnon: false,
        }
      )
    ).toEqual(['user:alice']);
  } finally {
    await handle.stop();
  }
});
