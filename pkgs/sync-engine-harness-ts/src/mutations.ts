import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { z } from 'zod';

export const setFolder = defineMutation({
  name: 'setFolder',
  args: z.object({ id: z.string(), title: z.string() }),
  async run({ tx, env }, { id, title }) {
    await tx.run(sql`
      INSERT INTO folders (id, title, owner_id)
      VALUES (${id}, ${title}, ${env.actorId})
      ON CONFLICT (id) DO UPDATE SET
        title = excluded.title,
        owner_id = excluded.owner_id,
        deleted_at = NULL
    `);
  },
});

export const deleteFolder = defineMutation({
  name: 'deleteFolder',
  args: z.object({ id: z.string() }),
  async run({ tx, env }, { id }) {
    const rows = await tx.query(sql<{ owner_id: string }>`
      SELECT owner_id FROM folders
      WHERE id = ${id} AND deleted_at IS NULL
    `);
    const row = rows[0];
    if (row === undefined) return;
    if (row.owner_id !== env.actorId) {
      throw new MutationError('FORBIDDEN', 'Only the folder owner can delete');
    }
    await tx.run(sql`
      UPDATE folders
      SET deleted_at = ${env.now().toISOString()}
      WHERE id = ${id} AND deleted_at IS NULL
    `);
  },
});

export const setNote = defineMutation({
  name: 'setNote',
  args: z.object({
    id: z.string(),
    title: z.string().optional(),
    body: z.string(),
    folderId: z.string().nullable().optional(),
  }),
  async run({ tx, env }, { id, title, body, folderId }) {
    const folder = folderId ?? null;
    const noteTitle = title ?? '';
    await tx.run(sql`
      INSERT INTO notes (id, folder_id, title, body, owner_id)
      VALUES (${id}, ${folder}, ${noteTitle}, ${body}, ${env.actorId})
      ON CONFLICT (id) DO UPDATE SET
        folder_id = excluded.folder_id,
        title = excluded.title,
        body = excluded.body,
        owner_id = excluded.owner_id,
        deleted_at = NULL
    `);
  },
});

export const deleteNote = defineMutation({
  name: 'deleteNote',
  args: z.object({ id: z.string() }),
  async run({ tx, env }, { id }) {
    const rows = await tx.query(sql<{ owner_id: string }>`
      SELECT owner_id FROM notes
      WHERE id = ${id} AND deleted_at IS NULL
    `);
    const row = rows[0];
    if (row === undefined) return;
    if (row.owner_id !== env.actorId) {
      throw new MutationError('FORBIDDEN', 'Only the note owner can delete');
    }
    await tx.run(sql`
      UPDATE notes
      SET deleted_at = ${env.now().toISOString()}
      WHERE id = ${id} AND deleted_at IS NULL
    `);
  },
});

export const moveNote = defineMutation({
  name: 'moveNote',
  args: z.object({
    id: z.string(),
    folderId: z.string().nullable(),
  }),
  async run({ tx, env }, { id, folderId }) {
    await tx.run(sql`
      UPDATE notes
      SET folder_id = ${folderId}, owner_id = ${env.actorId}
      WHERE id = ${id} AND deleted_at IS NULL
    `);
  },
});

export const illegalHardDeleteNote = defineMutation({
  name: 'illegalHardDeleteNote',
  args: z.object({ id: z.string() }),
  async run({ tx }, { id }) {
    await tx.run(sql`DELETE FROM notes WHERE id = ${id}`);
  },
});

export const serverRejectNote = defineMutation({
  name: 'serverRejectNote',
  args: z.object({ id: z.string(), body: z.string() }),
  async run({ tx, env }, { id, body }) {
    if (env.serverNow !== undefined) {
      throw new MutationError('FORBIDDEN', 'Server rejects this mutation');
    }
    await tx.run(sql`
      INSERT INTO notes (id, folder_id, title, body, owner_id)
      VALUES (${id}, ${null}, ${''}, ${body}, ${env.actorId})
      ON CONFLICT (id) DO UPDATE SET
        body = excluded.body,
        owner_id = excluded.owner_id,
        deleted_at = NULL
    `);
  },
});

export const pendingNote = defineMutation({
  name: 'pendingNote',
  args: z.object({
    id: z.string(),
    body: z.string(),
    title: z.string().optional(),
  }),
  pendingUx: 'pending',
  async run({ tx, env }, { id, body, title }) {
    await tx.run(sql`
      INSERT INTO notes (id, folder_id, title, body, owner_id)
      VALUES (${id}, ${null}, ${title ?? ''}, ${body}, ${env.actorId})
      ON CONFLICT (id) DO UPDATE SET
        title = excluded.title,
        body = excluded.body,
        owner_id = excluded.owner_id,
        deleted_at = NULL
    `);
    if (body === 'locally-refused') {
      throw new MutationError('LOCAL_REFUSAL', 'This body is not allowed.');
    }
    if (env.serverNow !== undefined && body === 'refused') {
      throw new MutationError('REFUSED', 'The server refuses this body.');
    }
  },
});

export const requiresOnlineNote = defineMutation({
  name: 'requiresOnlineNote',
  args: z.object({
    id: z.string(),
    body: z.string(),
    title: z.string().optional(),
    spaceId: z.string().optional(),
  }),
  requiresOnline: true,
  async run({ tx, env }, { id, body, title, spaceId }) {
    await tx.run(sql`
      INSERT INTO notes (id, folder_id, space_id, title, body, owner_id)
      VALUES (
        ${id}, ${null}, ${spaceId ?? null}, ${title ?? ''}, ${body}, ${env.actorId}
      )
      ON CONFLICT (id) DO UPDATE SET
        space_id = excluded.space_id,
        title = excluded.title,
        body = excluded.body,
        owner_id = excluded.owner_id,
        deleted_at = NULL
    `);
  },
});

export const setNoteV2 = defineMutation({
  name: 'setNoteV2',
  args: z.object({
    id: z.string(),
    title: z.string().optional(),
    body: z.string(),
    folderId: z.string().nullable().optional(),
  }),
  async run({ tx, env }, { id, title, body, folderId }) {
    const folder = folderId ?? null;
    const noteTitle = title ?? '';
    await tx.run(sql`
      INSERT INTO notes (id, folder_id, title, body, owner_id)
      VALUES (${id}, ${folder}, ${noteTitle}, ${body}, ${env.actorId})
      ON CONFLICT (id) DO UPDATE SET
        folder_id = excluded.folder_id,
        title = excluded.title,
        body = excluded.body,
        owner_id = excluded.owner_id,
        deleted_at = NULL
    `);
  },
});

export const setNoteNoFanout = defineMutation({
  name: 'setNoteNoFanout',
  args: z.object({
    id: z.string(),
    title: z.string().optional(),
    body: z.string(),
    folderId: z.string().nullable().optional(),
  }),
  async run({ tx, env }, { id, title, body, folderId }) {
    const folder = folderId ?? null;
    const noteTitle = title ?? '';
    await tx.run(sql`
      INSERT INTO notes (id, folder_id, title, body, owner_id)
      VALUES (${id}, ${folder}, ${noteTitle}, ${body}, ${env.actorId})
      ON CONFLICT (id) DO UPDATE SET
        folder_id = excluded.folder_id,
        title = excluded.title,
        body = excluded.body,
        owner_id = excluded.owner_id,
        deleted_at = NULL
    `);
  },
});

export const appendNote = defineMutation({
  name: 'appendNote',
  args: z.object({ id: z.string(), piece: z.string() }),
  async run({ tx, env }, { id, piece }) {
    await tx.run(sql`
      INSERT INTO notes (id, folder_id, title, body, owner_id)
      VALUES (${id}, ${null}, ${''}, ${piece}, ${env.actorId})
      ON CONFLICT (id) DO UPDATE SET
        body = notes.body || excluded.body,
        deleted_at = NULL
    `);
  },
});
