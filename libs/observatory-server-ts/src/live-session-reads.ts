import { LIVE_ONLINE_WINDOW_MS } from '@libs/observatory-shared-ts/live-session';
import { ONLINE_NOW_LIMIT } from '@libs/observatory-shared-ts/online-now-query';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { idents } from '@pkgs/sql-root-shared-ts/sql';
import { isoAt } from './ports';

export type SessionReader = Pick<SqlTx, 'query'>;

export type LiveSessionRow = {
  id: string;
  account_id: string;
  place: string;
  activity: string;
  game: string | null;
  heartbeat_at: string;
};

export type LiveSessionDetail = LiveSessionRow & {
  device_id: string;
  frame: string | null;
  frame_at: string | null;
};

const SESSION_COLUMNS = idents([
  'id',
  'account_id',
  'place',
  'activity',
  'game',
  'heartbeat_at',
]);

export function onlineCutoff(nowMs: number): string {
  return isoAt(nowMs - LIVE_ONLINE_WINDOW_MS);
}

export function readOnlineSessions(
  db: SessionReader,
  nowMs: number
): Promise<LiveSessionRow[]> {
  return db.query(sql<LiveSessionRow>`
    SELECT ${SESSION_COLUMNS} FROM population_live_sessions
    WHERE deleted_at IS NULL AND heartbeat_at > ${onlineCutoff(nowMs)}
    ORDER BY heartbeat_at DESC, id LIMIT ${ONLINE_NOW_LIMIT}`);
}

export async function readLiveSession(
  db: SessionReader,
  id: string,
  nowMs: number
): Promise<LiveSessionDetail | null> {
  const rows = await db.query(sql<LiveSessionDetail>`
    SELECT ${SESSION_COLUMNS}, device_id, frame, frame_at FROM population_live_sessions
    WHERE id = ${id} AND deleted_at IS NULL AND heartbeat_at > ${onlineCutoff(nowMs)}`);
  return rows[0] ?? null;
}
