import { expect } from 'bun:test';
import type { JsonValue } from '@pkgs/harness-root-shared-ts/json';
import type { Run } from '@pkgs/harness-root-shared-ts/run-types';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { z } from 'zod';

import type { SyncHarness } from './scenario-system';
import { clientIds, deviceId, rows as rowsObs } from './sync-observations';

function rowsOf<Schema extends z.ZodType>(schema: Schema) {
  return async (
    s: SyncHarness,
    label: string,
    nodeId: string,
    statement: Parameters<SqlClient['query']>[0]
  ): Promise<z.output<Schema>[]> =>
    z.array(schema).parse(await rowsObs(s, label, nodeId, statement));
}

const nameRowSchema = z.object({ name: z.string() });
const colorRowSchema = z.object({ color: z.string().nullable() });
const usernameRowSchema = z.object({ username: z.string().nullable() });

const liveNoteRowSchema = z.object({
  body: z.string(),
  title: z.string(),
  ownerId: z.string(),
  deletedAt: z.string().nullable(),
});

export type LiveNoteRow = z.infer<typeof liveNoteRowSchema>;

export async function liveNote(
  s: SyncHarness,
  nodeId: string,
  id: string
): Promise<LiveNoteRow | null> {
  const found = await rowsOf(liveNoteRowSchema)(
    s,
    'liveNote',
    nodeId,
    sql<LiveNoteRow>`
      SELECT body, title, owner_id AS "ownerId", deleted_at AS "deletedAt"
      FROM notes
      WHERE id = ${id}
    `
  );
  return found[0] ?? null;
}

const liveSpaceRowSchema = z.object({
  title: z.string(),
  ownerId: z.string(),
  deletedAt: z.string().nullable(),
});

export type LiveSpaceRow = z.infer<typeof liveSpaceRowSchema>;

export async function liveSpace(
  s: SyncHarness,
  nodeId: string,
  id: string
): Promise<LiveSpaceRow | null> {
  const found = await rowsOf(liveSpaceRowSchema)(
    s,
    'liveSpace',
    nodeId,
    sql<LiveSpaceRow>`
      SELECT title, owner_id AS "ownerId", deleted_at AS "deletedAt"
      FROM spaces
      WHERE id = ${id}
    `
  );
  return found[0] ?? null;
}

const noteRowSchema = z.object({
  id: z.string(),
  folderId: z.string().nullable(),
  title: z.string(),
  body: z.string(),
  ownerId: z.string(),
});

const folderRowSchema = z.object({
  id: z.string(),
  title: z.string(),
  ownerId: z.string(),
});

const openSessionRowSchema = z.object({
  id: z.string(),
  spaceId: z.string(),
  deviceId: z.string(),
});

export type NoteRow = z.infer<typeof noteRowSchema>;
export type FolderRow = z.infer<typeof folderRowSchema>;
export type OpenSessionRow = z.infer<typeof openSessionRowSchema>;

export async function liveNotes(
  s: SyncHarness,
  nodeId: string
): Promise<NoteRow[]> {
  return rowsOf(noteRowSchema)(
    s,
    'liveNotes',
    nodeId,
    sql<NoteRow>`
      SELECT id, folder_id AS "folderId", title, body, owner_id AS "ownerId"
      FROM notes
      WHERE deleted_at IS NULL
      ORDER BY id ASC
    `
  );
}

export async function liveFolders(
  s: SyncHarness,
  nodeId: string
): Promise<FolderRow[]> {
  return rowsOf(folderRowSchema)(
    s,
    'liveFolders',
    nodeId,
    sql<FolderRow>`
      SELECT id, title, owner_id AS "ownerId"
      FROM folders
      WHERE deleted_at IS NULL
      ORDER BY id ASC
    `
  );
}

const spaceMemberRowSchema = z.object({
  spaceId: z.string(),
  userId: z.string().nullable(),
});

export type SpaceMemberRow = z.infer<typeof spaceMemberRowSchema>;

export async function spaceMembers(
  s: SyncHarness,
  nodeId: string
): Promise<SpaceMemberRow[]> {
  return rowsOf(spaceMemberRowSchema)(
    s,
    'spaceMembers',
    nodeId,
    sql<SpaceMemberRow>`
      SELECT sp.id AS "spaceId", su.user_id AS "userId"
      FROM spaces sp
      LEFT JOIN spaces_users su
        ON su.space_id = sp.id AND su.deleted_at IS NULL
      WHERE sp.deleted_at IS NULL
      ORDER BY sp.id ASC, su.user_id ASC
    `
  );
}

const tagRowSchema = z.object({ id: z.string(), label: z.string() });

export type TagRow = z.infer<typeof tagRowSchema>;

export async function liveTags(
  s: SyncHarness,
  nodeId: string
): Promise<TagRow[]> {
  return rowsOf(tagRowSchema)(
    s,
    'liveTags',
    nodeId,
    sql<TagRow>`
      SELECT id, label FROM tags WHERE deleted_at IS NULL ORDER BY id ASC
    `
  );
}

export async function liveOpenSessions(
  s: SyncHarness,
  nodeId: string
): Promise<OpenSessionRow[]> {
  return rowsOf(openSessionRowSchema)(
    s,
    'liveOpenSessions',
    nodeId,
    sql<OpenSessionRow>`
      SELECT id, space_id AS "spaceId", device_id AS "deviceId"
      FROM spaces_open_sessions
      WHERE deleted_at IS NULL
      ORDER BY id ASC
    `
  );
}

export async function noteColumns(
  s: SyncHarness,
  nodeId: string
): Promise<{ readonly name: string }[]> {
  return rowsOf(nameRowSchema)(
    s,
    'noteColumns',
    nodeId,
    sql<{ name: string }>`SELECT name FROM pragma_table_info('notes')`
  );
}

export async function noteColor(
  s: SyncHarness,
  nodeId: string,
  id: string
): Promise<{ readonly color: string | null }[]> {
  return rowsOf(colorRowSchema)(
    s,
    `noteColor:${id}`,
    nodeId,
    sql<{ color: string | null }>`
      SELECT color FROM notes WHERE id = ${id} AND deleted_at IS NULL
    `
  );
}

export async function localTable(
  s: SyncHarness,
  nodeId: string,
  name: string
): Promise<{ readonly name: string }[]> {
  return rowsOf(nameRowSchema)(
    s,
    `localTable:${name}`,
    nodeId,
    sql<{ name: string }>`
      SELECT name FROM sqlite_master WHERE type = 'table' AND name = ${name}
    `
  );
}

export async function hasLocalTable(
  s: Run<SyncHarness>,
  nodeId: string,
  name: string
): Promise<boolean> {
  return (await s.read(localTable, nodeId, name)).length === 1;
}

function asRow(value: JsonValue): Record<string, JsonValue> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value
    : null;
}

export function noteBodyIs(body: string) {
  return (value: JsonValue): boolean => {
    const row = asRow(value);
    return row?.['deletedAt'] === null && row['body'] === body;
  };
}

export const noteLive = (value: JsonValue): boolean =>
  asRow(value)?.['deletedAt'] === null;

export const noteNotLive = (value: JsonValue): boolean => !noteLive(value);

export function hasTopic(topic: string) {
  return (value: JsonValue): boolean =>
    Array.isArray(value) && value.includes(topic);
}

export function lacksTopic(topic: string) {
  return (value: JsonValue): boolean =>
    Array.isArray(value) && !value.includes(topic);
}

export async function readLiveNoteIds(
  s: Run<SyncHarness>,
  nodeId: string
): Promise<string[]> {
  return (await s.read(liveNotes, nodeId)).map((n) => n.id);
}

export async function readNoteTombstoneAt(
  s: Run<SyncHarness>,
  nodeId: string,
  id: string
): Promise<string | null> {
  return (await s.read(liveNote, nodeId, id))?.deletedAt ?? null;
}

export async function isNoteLiveAt(
  s: Run<SyncHarness>,
  nodeId: string,
  id: string
): Promise<boolean> {
  const row = await s.read(liveNote, nodeId, id);
  return row !== null && row.deletedAt === null;
}

export async function expectLiveNoteAt(
  s: Run<SyncHarness>,
  nodeId: string,
  id: string,
  expected: { readonly body: string; readonly title?: string }
): Promise<void> {
  const row = await s.read(liveNote, nodeId, id);
  expect(row).not.toBeNull();
  expect(row?.deletedAt).toBeNull();
  expect(row?.body).toBe(expected.body);
  if (expected.title !== undefined) {
    expect(row?.title).toBe(expected.title);
  }
}

export async function expectNoteNotLiveAt(
  s: Run<SyncHarness>,
  nodeId: string,
  id: string
): Promise<void> {
  expect(await isNoteLiveAt(s, nodeId, id)).toBe(false);
}

export async function expectNotesAgree(
  s: Run<SyncHarness>,
  clientId: string
): Promise<void> {
  const local = await s.read(liveNotes, clientId);
  const server = await s.read(liveNotes, 'server');
  expect(local).toEqual(server);
}

export async function expectAllNotesAgree(
  s: Run<SyncHarness>,
  ids: readonly string[]
): Promise<void> {
  for (const id of ids) await expectNotesAgree(s, id);
}

export async function expectEveryClientNotesAgree(
  s: Run<SyncHarness>
): Promise<void> {
  await expectAllNotesAgree(s, await s.read(clientIds));
}

export async function expectOpenSessionAt(
  s: Run<SyncHarness>,
  clientId: string,
  spaceId: string
): Promise<void> {
  const device = await s.read(deviceId, clientId);
  const sessions = await s.read(liveOpenSessions, clientId);
  const owned = sessions.filter(
    (s) => s.spaceId === spaceId && s.deviceId === device
  );
  expect(owned.length).toBe(1);
}

export async function expectNoForeignOpenSessionsAt(
  s: Run<SyncHarness>,
  clientId: string
): Promise<void> {
  const device = await s.read(deviceId, clientId);
  const sessions = await s.read(liveOpenSessions, clientId);
  expect(sessions.filter((s) => s.deviceId !== device)).toEqual([]);
}

export async function expectFoldersAgree(
  s: Run<SyncHarness>,
  clientId: string
): Promise<void> {
  const local = await s.read(liveFolders, clientId);
  const server = await s.read(liveFolders, 'server');
  expect(local).toEqual(server);
}

export async function isSpaceLiveAt(
  s: Run<SyncHarness>,
  nodeId: string,
  id: string
): Promise<boolean> {
  const row = await s.read(liveSpace, nodeId, id);
  return row !== null && row.deletedAt === null;
}

export async function expectLiveSpaceAt(
  s: Run<SyncHarness>,
  nodeId: string,
  id: string,
  expected?: { readonly title?: string; readonly ownerId?: string }
): Promise<void> {
  const row = await s.read(liveSpace, nodeId, id);
  expect(row).not.toBeNull();
  expect(row?.deletedAt).toBeNull();
  if (expected?.title !== undefined) expect(row?.title).toBe(expected.title);
  if (expected?.ownerId !== undefined) {
    expect(row?.ownerId).toBe(expected.ownerId);
  }
}

export async function expectSpaceNotLiveAt(
  s: Run<SyncHarness>,
  nodeId: string,
  id: string
): Promise<void> {
  expect(await isSpaceLiveAt(s, nodeId, id)).toBe(false);
}

export async function profileUsername(
  s: SyncHarness,
  nodeId: string,
  profileId: string
): Promise<{ readonly username: string | null }[]> {
  return rowsOf(usernameRowSchema)(
    s,
    `profileUsername:${profileId}`,
    nodeId,
    sql<{ username: string | null }>`
      SELECT username FROM profile
      WHERE id = ${profileId} AND deleted_at IS NULL
      LIMIT 1
    `
  );
}

export async function readProfileUsernameAt(
  s: Run<SyncHarness>,
  nodeId: string,
  profileId: string
): Promise<string | null> {
  const found = await s.read(profileUsername, nodeId, profileId);
  const username = found[0]?.username;
  return typeof username === 'string' && username.length > 0 ? username : null;
}

export async function noteBodies(
  s: SyncHarness,
  nodeIds: readonly string[]
): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const nodeId of nodeIds) {
    for (const note of await liveNotes(s, nodeId)) {
      out[`${nodeId}/${note.id}`] = note.body;
    }
  }
  return out;
}

export function goesBack(): ((seen: Record<string, string>) => boolean) & {
  readonly changes: () => number;
  readonly wentBack: () => string | null;
} {
  const history = new Map<string, string[]>();
  let moves = 0;
  let back: string | null = null;
  const pred = (seen: Record<string, string>): boolean => {
    for (const [key, body] of Object.entries(seen)) {
      const shown = history.get(key) ?? [];
      const last = shown[shown.length - 1];
      if (last === body) continue;
      if (shown.includes(body)) {
        back = `${key} went back from "${String(last)}" to "${body}"`;
        return true;
      }
      if (last !== undefined) moves += 1;
      history.set(key, [...shown, body]);
    }
    return false;
  };
  return Object.assign(pred, { changes: () => moves, wentBack: () => back });
}
