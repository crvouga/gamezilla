import sql, { bulk } from '@pkgs/sql-root-shared-ts/sql';
import { runSqlChunks } from '@pkgs/sql-root-shared-ts/sql-batches';

import type { HarnessServer } from './server';
import { NOTES_ALL_TOPIC } from './topics';

export async function seedLargeCatalogNotes(
  server: HarnessServer,
  args: {
    readonly count: number;
    readonly notify?: boolean;
  }
): Promise<void> {
  const count = Math.max(1, Math.min(args.count, 5_000));
  const ownerId = 'seed';
  const rows = Array.from({ length: count }, (_, i) => [
    `bulk-${i}`,
    null,
    '',
    'bulk-body',
    ownerId,
  ]);
  await server.db.transaction(async (tx) => {
    await runSqlChunks(rows, 150, async (chunk) => {
      await tx.run(sql`
        INSERT INTO notes (id, folder_id, title, body, owner_id)
        VALUES ${bulk(chunk)}
      `);
    });
  });
  if (args.notify === true) {
    await server.notifyFanout({
      topics: [NOTES_ALL_TOPIC],
      tables: ['notes'],
      label: 'seedLargeCatalogNotes',
    });
  }
}
