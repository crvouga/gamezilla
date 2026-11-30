import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import { z } from 'zod';

export const appendNoteToken = defineMutation({
  name: 'appendNoteToken',
  args: z.object({
    id: z.string(),
    token: z.string(),
  }),
  async run({ tx }, { id, token }) {
    await tx.run(sql`
      UPDATE notes
      SET body = body || ${`|${token}`}
      WHERE id = ${id} AND deleted_at IS NULL
    `);
  },
});

export function appendedTokens(body: string): string[] {
  return body.split('|').slice(1);
}
