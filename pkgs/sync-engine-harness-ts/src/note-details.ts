import { defineAction } from '@pkgs/harness-root-shared-ts/define-action';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { z } from 'zod';
import { requireClient } from './regression-support';
import type { SyncHarness } from './scenario-system';
import { rows } from './sync-observations';

const tagRows = z.array(z.object({ label: z.string() }));

function dbOf(s: SyncHarness, nodeId: string) {
  return nodeId === 'server' ? s.server.db : requireClient(s, nodeId).db;
}

export const colourNote = defineAction({
  name: 'colourNote',
  act: async (
    s: SyncHarness,
    nodeId: string,
    noteId: string,
    colour: string
  ) => {
    await dbOf(s, nodeId).run(sql`
      UPDATE notes SET color = ${colour} WHERE id = ${noteId}
    `);
  },
});

export const tagNote = defineAction({
  name: 'tagNote',
  act: async (
    s: SyncHarness,
    nodeId: string,
    noteId: string,
    label: string
  ) => {
    await dbOf(s, nodeId).run(sql`
      INSERT INTO tags (id, label, owner_id)
      VALUES (${`${noteId}:${label}`}, ${label}, ${nodeId})
      ON CONFLICT (id) DO UPDATE SET label = excluded.label, deleted_at = NULL
    `);
  },
});

export async function noteTags(
  s: SyncHarness,
  nodeId: string,
  noteId: string
): Promise<string[]> {
  const found = tagRows.parse(
    await rows(
      s,
      `noteTags:${noteId}`,
      nodeId,
      sql<{ label: string }>`
        SELECT label FROM tags
        WHERE id LIKE ${`${noteId}:%`} AND deleted_at IS NULL
        ORDER BY label ASC
      `
    )
  );
  return found.map((row) => row.label);
}
