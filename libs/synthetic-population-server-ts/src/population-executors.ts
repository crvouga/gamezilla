import type { SyntheticPopulationCommand } from '@libs/synthetic-population-shared-ts/config';
import { syntheticPopulationConfigSchema } from '@libs/synthetic-population-shared-ts/config';
import {
  commandSyntheticUser,
  configureSyntheticPopulation,
  inspectSyntheticUser,
  POPULATION_OPERATION_REJECTIONS,
} from '@libs/synthetic-population-shared-ts/population-operations';
import type { MutationExecutor } from '@pkgs/sync-engine-results-shared-ts/mutation-executor';
import { implementMutation } from '@pkgs/sync-engine-server-ts/implement-mutation';
import { rejectOperation } from '@pkgs/sync-engine-server-ts/operation-errors';
import { z } from 'zod';
import { bulkCommandExecutor } from './population-bulk-executor';
import type { PopulationRun } from './population-execution';
import { populationRun } from './population-execution';
import { replayExecutor } from './population-replay-executor';

const REFUSALS = POPULATION_OPERATION_REJECTIONS;

const repeatable = (): Promise<{ readonly found: false }> =>
  Promise.resolve({ found: false });

const applied = z.object({ accepted: z.literal(true) });

export function applyUserCommand(
  run: PopulationRun,
  userId: string,
  command: SyntheticPopulationCommand['command']
): Promise<{ readonly accepted: true }> {
  return run.ctx.operation.step('command', {
    run: async () => {
      const accepted = await run.admin.command(
        userId,
        { operationId: run.ctx.operation.id, command },
        run.actorId
      );
      if (!accepted)
        throw rejectOperation(
          REFUSALS.userNotFound,
          'Synthetic User not found.'
        );
      return { accepted: true as const };
    },
    result: applied,
    reconcile: repeatable,
  });
}

const configureExecutor = implementMutation(configureSyntheticPopulation, {
  execute: async (ctx, value) => {
    const run = populationRun(ctx);
    const config = await ctx.operation.step('configure', {
      run: async (key) => {
        const saved = await run.admin.configure(value, run.actorId, key);
        if (saved === null)
          throw rejectOperation(
            REFUSALS.configurationChanged,
            'Configuration changed. Refresh before saving.'
          );
        return saved;
      },
      result: syntheticPopulationConfigSchema,
      reconcile: async (key) =>
        (await run.reads.eventRecorded(key, 'SyntheticPopulationConfigured'))
          ? { found: true, value: await run.reads.config() }
          : { found: false },
    });
    return { config };
  },
});

const commandExecutor = implementMutation(commandSyntheticUser, {
  execute: async (ctx, { userId, command }) => {
    await applyUserCommand(populationRun(ctx), userId, command);
    return { userId, command };
  },
});

const inspectExecutor = implementMutation(inspectSyntheticUser, {
  execute: async (ctx, { userId }) => {
    await applyUserCommand(populationRun(ctx), userId, 'inspect');
    return { userId };
  },
});

export function syntheticPopulationExecutors(): readonly MutationExecutor<
  unknown,
  unknown
>[] {
  return [
    configureExecutor,
    commandExecutor,
    inspectExecutor,
    bulkCommandExecutor,
    replayExecutor,
  ];
}
