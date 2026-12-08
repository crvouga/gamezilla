import type { TestMutationVerdict } from '@libs/app-root-shared-ts/test-mutations';
import {
  DEVICE_ID_KEY,
  LAST_LOCAL_ACCOUNT_ID_KEY,
} from '@libs/auth-shared-ts/auth-storage-keys';
import { deviceMutationEnv } from '@libs/auth-shared-ts/device-mutation-env';
import { createMutationClient } from '@pkgs/sync-engine-client-ts/create-mutation-client';
import { awaitMutationVerdict } from '@pkgs/sync-engine-client-ts/mutation-status';
import type { Harness } from './create-harness';
import type { DeviceMutations } from './webview-mutations';

export function inProcessMutations(
  harness: Harness,
  actorId: string
): DeviceMutations {
  const verdicts = new Map<string, TestMutationVerdict | null>();
  let nextTicket = 0;
  return {
    send: async (name, args) => {
      const live = await harness.spawnClient(actorId);
      const env = live.env;
      const owner = env.secureStorage.getValue(LAST_LOCAL_ACCOUNT_ID_KEY);
      if (!owner) {
        throw new Error(`${actorId} has no account for mutation ${name}`);
      }
      const engine = live.syncEnginePool.peekReady(
        env.resolveDatabaseName({ userId: owner })
      );
      if (engine === null) {
        throw new Error(`${actorId}'s app is not ready for mutation ${name}`);
      }
      const registry = await live.syncEnginePool.mutationRegistry();
      const mutation = Object.values(registry).find((m) => m.name === name);
      if (mutation === undefined) {
        throw new Error(`Unknown mutation ${name}`);
      }
      const client = createMutationClient({
        db: engine.db,
        registry,
        env: {
          ...deviceMutationEnv(owner, env),
          turnGames: harness.composition.app.turnGames,
        },
        ids: { clientId: String(env.secureStorage.getValue(DEVICE_ID_KEY)) },
        createId: env.createId,
        connectivity: { isOnline: () => engine.status.getSnapshot().online },
        awaitVerdict: (id) => awaitMutationVerdict(engine, id),
        onQueued: ({ mutation: def, args: queuedArgs, capture }) => {
          engine.wakeUploads();
          engine.notifyLocalMutation(def, queuedArgs, capture);
        },
      });
      nextTicket += 1;
      const ticket = String(nextTicket);
      verdicts.set(ticket, null);
      void client.mutate(mutation, args).then(
        (result) => {
          verdicts.set(ticket, { result });
        },
        (error: unknown) => {
          verdicts.set(ticket, {
            error: error instanceof Error ? error.message : String(error),
          });
        }
      );
      return ticket;
    },
    verdict: (ticket) => Promise.resolve(verdicts.get(ticket) ?? null),
  };
}
