import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import { z } from 'zod';

export const closeStoppedOpenSessionsMutation = defineMutation({
  name: 'closeStoppedOpenSessions',
  args: z.object({}),
  async run({ tx, env }) {
    await tx.run(sql`
      UPDATE spaces_open_sessions
      SET deleted_at = ${env.now().toISOString()}
      WHERE deleted_at IS NULL
        AND space_id IN (SELECT id FROM spaces WHERE (stopped_at IS NOT NULL OR ended_at IS NOT NULL))
    `);
  },
});

/** The name older clients queued this mutation under; see `endSpaceMutation`. */
export const closeEndedOpenSessionsMutation = defineMutation({
  name: 'closeEndedOpenSessions',
  args: closeStoppedOpenSessionsMutation.args,
  run: closeStoppedOpenSessionsMutation.run,
});
