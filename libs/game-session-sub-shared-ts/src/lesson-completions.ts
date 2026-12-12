import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';
import type { TopicMapEntry } from '@pkgs/sync-engine-shared-ts/topic-map';
import { z } from 'zod';

export const lessonCompletions = defineTable({
  domain: 'game',
  name: 'game_lesson_completions',
  columns: {
    owner_id: 'text',
    game_id: 'text',
    lesson_id: 'text',
  },
  uniqueIndexes: [['owner_id', 'game_id', 'lesson_id']],
});

export type GameLessonCompletionRow = {
  readonly id: string;
  readonly owner_id: string;
  readonly game_id: string;
  readonly lesson_id: string;
  readonly created_at: string;
  readonly updated_at: string;
  readonly deleted_at: string | null;
};

export const lessonCompletionTopic: TopicMapEntry = {
  topics: (row, ctx) => [`user:${String(row['owner_id'] ?? ctx.actorId)}`],
};

const catalogKey = z.string().regex(/^[a-z][a-z0-9-]{0,63}$/);

export const completeGameLesson = defineMutation({
  name: 'completeGameLesson',
  args: z.object({ game: catalogKey, lesson: catalogKey }),
  async run({ env, tx }, { game, lesson }) {
    const owner = env.actorId;
    const iso = env.now().toISOString();
    await tx.run(sql`INSERT INTO game_lesson_completions
      (id, owner_id, game_id, lesson_id, created_at, updated_at, deleted_at)
      VALUES (${`${owner}:${game}:${lesson}`}, ${owner}, ${game}, ${lesson}, ${iso}, ${iso}, ${null})
      ON CONFLICT (id) DO UPDATE SET updated_at = excluded.updated_at, deleted_at = ${null}`);
  },
});

export const myLessonCompletions = defineQuery({
  name: 'myLessonCompletions',
  async run({ db, env }) {
    return {
      game_lesson_completions: await db.query(sql`
        SELECT * FROM game_lesson_completions WHERE owner_id = ${env.actorId} ORDER BY id
      `),
    };
  },
});
