import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  pageOf,
  snapshotTokenOf,
} from '@pkgs/sync-engine-results-shared-ts/result-pages';
import { rankEntries } from '@pkgs/sync-engine-results-shared-ts/result-ranking';
import { resultRunnerRegistry } from '@pkgs/sync-engine-results-shared-ts/result-runner';
import { wireCount } from '@pkgs/sync-engine-results-shared-ts/result-values';
import { implementQuery } from '@pkgs/sync-engine-server-ts/implement-query';
import { NOTES_AUTH_GATE_FOLDER_ID } from './queries';
import {
  authorLeaderboard,
  folderSummary,
  guardedTotal,
  notesByDay,
  notesPage,
  notesToday,
  notesTotal,
  utcDay,
} from './result-queries';

const notesTotalRunner = implementQuery(notesTotal, {
  async run({ db }) {
    const [row] = await db.query(sql<{ n: number | string }>`
      SELECT COUNT(*) AS n FROM notes WHERE deleted_at IS NULL
    `);
    return wireCount(row?.['n'] ?? 0);
  },
});

const guardedTotalRunner = implementQuery(guardedTotal, {
  async authorize({ db, env }) {
    const gate = await db.query(sql<{ owner_id: string }>`
      SELECT owner_id FROM folders
      WHERE id = ${NOTES_AUTH_GATE_FOLDER_ID} AND deleted_at IS NULL
    `);
    return gate[0]?.['owner_id'] === env.actorId;
  },
  async run({ db }) {
    const [row] = await db.query(sql<{ n: number | string }>`
      SELECT COUNT(*) AS n FROM notes WHERE deleted_at IS NULL
    `);
    return wireCount(row?.['n'] ?? 0);
  },
});

const folderSummaryRunner = implementQuery(folderSummary, {
  async run({ db }, { folderId }) {
    const folders = await db.query(sql<{ title: string }>`
      SELECT title FROM folders WHERE id = ${folderId} AND deleted_at IS NULL
    `);
    const [totals] = await db.query(sql<{
      n: number | string;
      chars: number | string | null;
    }>`
      SELECT COUNT(*) AS n, COALESCE(SUM(LENGTH(body)), 0) AS chars
      FROM notes WHERE folder_id = ${folderId} AND deleted_at IS NULL
    `);
    return {
      title: folders[0]?.['title'] ?? null,
      notes: wireCount(totals?.['n'] ?? 0),
      characters: wireCount(totals?.['chars'] ?? 0),
    };
  },
});

const notesByDayRunner = implementQuery(notesByDay, {
  async run({ db }) {
    const rows = await db.query(sql<{ day: string; n: number | string }>`
      SELECT SUBSTR(CAST(created_at AS TEXT), 1, 10) AS day, COUNT(*) AS n
      FROM notes WHERE deleted_at IS NULL
      GROUP BY SUBSTR(CAST(created_at AS TEXT), 1, 10)
      ORDER BY day ASC
    `);
    return {
      buckets: rows.map((row) => ({
        day: String(row['day']),
        notes: wireCount(row['n']),
      })),
    };
  },
});

const authorLeaderboardRunner = implementQuery(authorLeaderboard, {
  async run({ db, env }, { top }) {
    const rows = await db.query(sql<{ id: string; score: number | string }>`
      SELECT owner_id AS id, COUNT(*) AS score
      FROM notes WHERE deleted_at IS NULL
      GROUP BY owner_id
    `);
    const ranked = rankEntries(
      rows.map((row) => ({
        id: String(row['id']),
        score: wireCount(row['score']),
      }))
    );
    return {
      entries: ranked.slice(0, top),
      total: ranked.length,
      me: ranked.find((entry) => entry.id === env.actorId) ?? null,
    };
  },
});

const notesTodayRunner = implementQuery(notesToday, {
  async run({ db, env }) {
    const day = utcDay(env.now().getTime()).key;
    const [row] = await db.query(sql<{ n: number | string }>`
      SELECT COUNT(*) AS n FROM notes
      WHERE deleted_at IS NULL AND CAST(created_at AS TEXT) LIKE ${`${day}%`}
    `);
    return wireCount(row?.['n'] ?? 0);
  },
});

const notesPageRunner = implementQuery(notesPage, {
  async run({ db }, { cursor, size }) {
    const rows = await db.query(sql<{ id: string; title: string }>`
      SELECT id, title FROM notes WHERE deleted_at IS NULL
      ORDER BY title ASC, id ASC
    `);
    const items = rows.map((row) => ({
      id: String(row['id']),
      title: String(row['title']),
    }));
    return pageOf({ items, snapshot: snapshotTokenOf(items), cursor, size });
  },
});

export const exampleResultRunners = resultRunnerRegistry([
  notesTotalRunner,
  guardedTotalRunner,
  folderSummaryRunner,
  notesByDayRunner,
  authorLeaderboardRunner,
  notesTodayRunner,
  notesPageRunner,
]);
