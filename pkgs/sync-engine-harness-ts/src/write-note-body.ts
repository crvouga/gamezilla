import sql from '@pkgs/sql-root-shared-ts/sql';

import type { HarnessServer } from './server';
import { NOTES_ALL_TOPIC } from './topics';

export async function writeNoteBody(
  server: HarnessServer,
  args: {
    readonly id: string;
    readonly body: string;
    readonly notify?: boolean;
  }
): Promise<void> {
  await server.db.run(sql`
    UPDATE notes SET body = ${args.body} WHERE id = ${args.id}
  `);
  if (args.notify === true) {
    await server.notifyFanout({
      topics: [NOTES_ALL_TOPIC],
      tables: ['notes'],
      label: 'writeNoteBody',
    });
  }
}
