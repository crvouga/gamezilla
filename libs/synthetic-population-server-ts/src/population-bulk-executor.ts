import type { SyntheticPopulationBulkCommand } from '@libs/synthetic-population-shared-ts/config';
import {
  commandAllSyntheticUsers,
  POPULATION_BULK_BATCH_SIZE,
  POPULATION_OPERATION_REJECTIONS,
} from '@libs/synthetic-population-shared-ts/population-operations';
import { implementMutation } from '@pkgs/sync-engine-server-ts/implement-mutation';
import {
  leaveOperationUnresolved,
  rejectOperation,
} from '@pkgs/sync-engine-server-ts/operation-errors';
import { z } from 'zod';
import type { PopulationRun } from './population-execution';
import { populationRun } from './population-execution';
import type { BulkBatch } from './synthetic-population-bulk-command';

export const POPULATION_BULK_MAX_BATCHES = 400;

const repeatable = (): Promise<{ readonly found: false }> =>
  Promise.resolve({ found: false });

const begun = z.object({ begun: z.literal(true) });
const batchResult = z.object({
  count: z.number().int().nonnegative(),
  last: z.string().nullable(),
});
const finished = z.object({ finished: z.literal(true) });

type Reach = {
  readonly usersReached: number;
  readonly batches: number;
  readonly complete: boolean;
};

function begin(
  run: PopulationRun,
  value: SyntheticPopulationBulkCommand
): Promise<unknown> {
  return run.ctx.operation.step('begin', {
    run: async () => {
      if (!(await run.bulk.begin(value, run.actorId)))
        throw rejectOperation(
          POPULATION_OPERATION_REJECTIONS.commandReused,
          'Command identifier reused.'
        );
      return { begun: true as const };
    },
    result: begun,
    reconcile: repeatable,
  });
}

async function reachEveryUser(
  run: PopulationRun,
  command: SyntheticPopulationBulkCommand['command']
): Promise<Reach> {
  let after: string | null = null;
  let usersReached = 0;
  for (let batches = 0; batches < POPULATION_BULK_MAX_BATCHES; batches++) {
    const cursor: string | null = after;
    const batch: BulkBatch = await run.ctx.operation.step(
      `batch:${String(batches)}`,
      {
        run: () => run.bulk.apply(command, cursor, POPULATION_BULK_BATCH_SIZE),
        result: batchResult,
        reconcile: repeatable,
      }
    );
    if (batch.last === null) return { usersReached, batches, complete: true };
    usersReached += batch.count;
    after = batch.last;
    if (batch.count < POPULATION_BULK_BATCH_SIZE)
      return { usersReached, batches: batches + 1, complete: true };
  }
  return {
    usersReached,
    batches: POPULATION_BULK_MAX_BATCHES,
    complete: false,
  };
}

function finish(
  run: PopulationRun,
  value: SyntheticPopulationBulkCommand,
  usersReached: number
): Promise<unknown> {
  return run.ctx.operation.step('finish', {
    run: async (key) => {
      await run.bulk.finish({
        value,
        actorId: run.actorId,
        correlationId: key,
        usersReached,
      });
      return { finished: true as const };
    },
    result: finished,
    reconcile: async (key) =>
      (await run.reads.eventRecorded(key, 'AdministrativeCommand'))
        ? { found: true, value: { finished: true as const } }
        : { found: false },
  });
}

export const bulkCommandExecutor = implementMutation(commandAllSyntheticUsers, {
  execute: async (ctx, { command }) => {
    const run = populationRun(ctx);
    const value = { operationId: ctx.operation.id, command };
    await begin(run, value);
    const reach = await reachEveryUser(run, command);
    if (!reach.complete)
      throw leaveOperationUnresolved(
        'population_batch_limit',
        'The command stopped at its bounded number of batches; some Synthetic Users may not have changed.'
      );
    await finish(run, value, reach.usersReached);
    return {
      command,
      usersReached: reach.usersReached,
      batches: reach.batches,
    };
  },
});
