import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';
import type { ResultPeriod } from '@pkgs/sync-engine-shared-ts/result-query';
import { z } from 'zod';
import { NOTES_ALL_TOPIC } from './topics';

const count = z.number().int().min(0);
const notesTopic = () => [NOTES_ALL_TOPIC];

export function utcDay(nowMs: number): ResultPeriod {
  const day = new Date(nowMs);
  return {
    key: day.toISOString().slice(0, 10),
    endsAtMs: Date.UTC(
      day.getUTCFullYear(),
      day.getUTCMonth(),
      day.getUTCDate() + 1
    ),
  };
}

export const notesTotal = defineQuery({
  name: 'notesTotal',
  result: count,
  retention: 'essential',
  prewarm: () => ({}),
  entryChannel: notesTopic,
});

export const guardedTotal = defineQuery({
  name: 'guardedTotal',
  result: count,
  retention: 'essential',
  entryChannel: notesTopic,
});

export const folderSummary = defineQuery({
  name: 'folderSummary',
  params: z.object({ folderId: z.string().min(1) }),
  result: z.object({
    title: z.string().nullable(),
    notes: count,
    characters: count,
  }),
  sampleParams: { folderId: 'folder-sample' },
  entryChannel: notesTopic,
});

export const notesByDay = defineQuery({
  name: 'notesByDay',
  result: z.object({
    buckets: z.array(z.object({ day: z.string(), notes: count })),
  }),
  entryChannel: notesTopic,
});

const leaderboardEntry = z.object({
  rank: z.number().int().min(1),
  id: z.string(),
  score: count,
});

export const authorLeaderboard = defineQuery({
  name: 'authorLeaderboard',
  params: z.object({ top: z.number().int().min(1).max(100) }),
  result: z.object({
    entries: z.array(leaderboardEntry),
    total: count,
    me: leaderboardEntry.nullable(),
  }),
  sampleParams: { top: 3 },
  entryChannel: notesTopic,
});

export const notesToday = defineQuery({
  name: 'notesToday',
  result: count,
  period: utcDay,
  staleAfterMs: 60_000,
  entryChannel: notesTopic,
});

const pageItem = z.object({ id: z.string(), title: z.string() });

export const notesPage = defineQuery({
  name: 'notesPage',
  params: z.object({
    cursor: z.string().nullable(),
    size: z.number().int().min(1).max(50),
  }),
  result: z.discriminatedUnion('kind', [
    z.object({
      kind: z.literal('page'),
      snapshot: z.string(),
      items: z.array(pageItem),
      next: z.string().nullable(),
    }),
    z.object({ kind: z.literal('restart'), snapshot: z.string() }),
  ]),
  sampleParams: { cursor: null, size: 2 },
  entryChannel: notesTopic,
});

export const folderNotes = defineQuery({
  name: 'folderNotes',
  params: z.object({ folderId: z.string().min(1) }),
  sampleParams: { folderId: 'folder-sample' },
  entryChannel: notesTopic,
  read: ({ folderId }) => sql<{ id: string; title: string; body: string }>`
    SELECT id, title, body FROM notes
    WHERE folder_id = ${folderId} AND deleted_at IS NULL
    ORDER BY id ASC
  `,
  async run({ db }, { folderId }) {
    const notes = await db.query(sql<{
      id: string;
      folder_id: string | null;
      title: string;
      body: string;
      owner_id: string;
      deleted_at: string | null;
    }>`
      SELECT id, folder_id, title, body, owner_id, deleted_at FROM notes
      WHERE folder_id = ${folderId}
      ORDER BY id ASC
    `);
    return { notes };
  },
});

export const exampleResultQueries = [
  notesTotal,
  folderSummary,
  notesByDay,
  authorLeaderboard,
  notesToday,
  notesPage,
  guardedTotal,
] as const;
