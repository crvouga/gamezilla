import type { SyntheticPopulationBulkCommand } from '@libs/synthetic-population-shared-ts/config';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { SyntheticPopulationPorts } from './records';
import { isoAt } from './records';
import { SyntheticPopulationRepository } from './synthetic-population-repository';

export type BulkBatch = {
  readonly count: number;
  readonly last: string | null;
};

export type BulkFinish = {
  readonly value: SyntheticPopulationBulkCommand;
  readonly actorId: string;
  readonly correlationId: string;
  readonly usersReached: number;
};

export class SyntheticPopulationBulkCommands {
  constructor(
    private readonly db: SqlClient,
    private readonly ports: SyntheticPopulationPorts
  ) {}

  async begin(
    value: SyntheticPopulationBulkCommand,
    actorId: string
  ): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const now = isoAt(this.ports.clock.now());
      const rows = await tx.query(
        sql<{
          id: string;
        }>`INSERT INTO population_commands (id, created_at, updated_at, user_id, actor_id, command, completed_at) VALUES (${value.operationId}, ${now}, ${now}, ${null}, ${actorId}, ${value.command}, ${now}) ON CONFLICT (id) DO NOTHING RETURNING id`
      );
      if (rows.length > 0) return true;
      const previous = await tx.query(
        sql<{
          command: string;
          actor_id: string;
        }>`SELECT command, actor_id FROM population_commands WHERE id = ${value.operationId} AND user_id IS NULL`
      );
      return (
        previous[0]?.command === value.command &&
        previous[0]?.actor_id === actorId
      );
    });
  }

  async apply(
    command: SyntheticPopulationBulkCommand['command'],
    after: string | null,
    size: number
  ): Promise<BulkBatch> {
    return this.db.transaction(async (tx) => {
      const now = isoAt(this.ports.clock.now());
      const start = after ?? '';
      const ids = await tx.query(
        sql<{
          id: string;
        }>`SELECT id FROM population_users WHERE deleted_at IS NULL AND id > ${start} ORDER BY id LIMIT ${size}`
      );
      const last = ids.at(-1)?.id ?? null;
      if (last === null) return { count: 0, last };
      await tx.run(
        sql`UPDATE population_users SET paused = ${command === 'pause-all'}, updated_at = ${now} WHERE deleted_at IS NULL AND id > ${start} AND id <= ${last}`
      );
      return { count: ids.length, last };
    });
  }

  async finish(done: BulkFinish): Promise<void> {
    await this.db.transaction((tx) =>
      new SyntheticPopulationRepository(tx, this.ports).event({
        name: 'AdministrativeCommand',
        correlationId: done.correlationId,
        context: {
          actorId: done.actorId,
          command: done.value.command,
          operationId: done.value.operationId,
          usersReached: done.usersReached,
        },
      })
    );
    await this.ports.notify();
  }
}
