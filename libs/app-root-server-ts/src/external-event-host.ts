import type { ExternalEventHandlerDeclaration } from '@libs/sub-shared-ts/server';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { processExternalEvents } from '@pkgs/sync-engine-server-ts/external-events';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';

export type ExternalEventHost = {
  readonly drain: (db: SqlClient) => Promise<number>;
};

export function createExternalEventHost(deps: {
  readonly declarations: readonly ExternalEventHandlerDeclaration[];
  readonly now: () => number;
  readonly createId: CreateId;
}): ExternalEventHost {
  return {
    async drain(db) {
      const pending = await db.query(sql<{ source: string }>`
        SELECT DISTINCT source FROM sync_engine_external_events
        WHERE status = ${'received'} AND deleted_at IS NULL
      `);
      let processed = 0;
      for (const { source } of pending) {
        const declaration = deps.declarations.find((candidate) =>
          source.startsWith(candidate.prefix)
        );
        if (declaration === undefined) continue;
        const result = await processExternalEvents(
          { db, now: deps.now, createId: deps.createId },
          source,
          declaration.handler({
            sql: db,
            now: deps.now,
            createId: deps.createId,
          })
        );
        processed += result.processed;
      }
      return processed;
    },
  };
}

let current: ExternalEventHost | null = null;

export function setExternalEventHost(host: ExternalEventHost | null): void {
  current = host;
}

export function getExternalEventHost(): ExternalEventHost | null {
  return current;
}
