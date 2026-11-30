import sql from '@pkgs/sql-root-shared-ts/sql';

import type { HarnessServer } from './server';
import { NOTES_ALL_TOPIC } from './topics';

export async function insertCatalogNote(
  server: HarnessServer,
  args: {
    readonly id: string;
    readonly body: string;
    readonly title?: string;
    readonly notify?: boolean;
  }
): Promise<void> {
  const title = args.title ?? '';
  const ownerId = 'seed';
  await server.db.run(sql`
    INSERT INTO notes (id, folder_id, title, body, owner_id)
    VALUES (${args.id}, NULL, ${title}, ${args.body}, ${ownerId})
  `);
  if (args.notify === true) {
    await server.notifyFanout({
      topics: [NOTES_ALL_TOPIC],
      tables: ['notes'],
      label: 'insertCatalogNote',
    });
  }
}
