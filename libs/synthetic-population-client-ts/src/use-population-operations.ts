import type {
  SyntheticPopulationBulkCommand,
  SyntheticPopulationConfig,
} from '@libs/synthetic-population-shared-ts/config';
import {
  commandAllSyntheticUsers,
  commandSyntheticUser,
  configureSyntheticPopulation,
  inspectSyntheticUser,
  replaySyntheticUser,
} from '@libs/synthetic-population-shared-ts/population-operations';
import { useTimers } from '@pkgs/clock-client-ts/solid';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import {
  type PopulationOperationDeps,
  runPopulationOperation,
} from './run-population-operation';

export type UserCommand = 'pause' | 'resume' | 'restart' | 'inspect';

function usePopulationOperationDeps(): PopulationOperationDeps {
  const client = useMutationClient();
  const engine = useSyncEngine();
  const timers = useTimers();
  return {
    mutate: (m, args) => client.mutate(m, args),
    openOperation: (def, selection) => engine.openOperation(def, selection),
    timers,
  };
}

export function usePopulationOperations() {
  const deps = usePopulationOperationDeps();
  return {
    async configure(config: SyntheticPopulationConfig) {
      const done = await runPopulationOperation(
        deps,
        configureSyntheticPopulation,
        config
      );
      return done.config;
    },
    async commandUser(userId: string, command: UserCommand) {
      if (command === 'inspect')
        await runPopulationOperation(deps, inspectSyntheticUser, { userId });
      else
        await runPopulationOperation(deps, commandSyntheticUser, {
          userId,
          command,
        });
    },
    async commandEvery(command: SyntheticPopulationBulkCommand['command']) {
      await runPopulationOperation(deps, commandAllSyntheticUsers, {
        command,
      });
    },
    async replay(userId: string) {
      await runPopulationOperation(deps, replaySyntheticUser, { userId });
    },
  };
}
