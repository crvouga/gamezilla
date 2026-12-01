import {
  apiRequestAsyncLocalStorage,
  requireRequestStore,
} from '@libs/app-root-shared-ts/request-scope';
import { UnauthorizedError } from '@libs/auth-shared-ts/unauthorized-error';
import { serverPubSub } from '@libs/pubsub-server-ts/server-pubsub';
import { SYNTHETIC_POPULATION_TOPIC } from '@libs/synthetic-population-shared-ts/synthetic-population-topic';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { notifyChannels } from '@pkgs/sync-engine-server-ts/notify-channels';

export const SYNTHETIC_POPULATION_NOTIFIED_TABLES = [
  'population_commands',
  'population_config',
  'population_events',
  'population_users',
  'population_workers',
] as const;

export type PopulationNotifyTarget = {
  readonly sql: SqlClient;
  readonly now: () => number;
};

export async function readSecret(name: string): Promise<string> {
  const value = (
    await requireRequestStore().secretStore.getOptional(name)
  )?.readSecretValue();
  if (value === undefined || value.length < 32)
    throw new UnauthorizedError('Synthetic Population is not configured');
  return value;
}

export async function notifyPopulationChanged(
  target: PopulationNotifyTarget
): Promise<void> {
  await notifyChannels({
    pubsub: serverPubSub() ?? null,
    sql: target.sql,
    topics: [SYNTHETIC_POPULATION_TOPIC as Topic],
    tables: SYNTHETIC_POPULATION_NOTIFIED_TABLES,
    label: 'synthetic-population',
    now: target.now,
  });
}

export async function notifySyntheticPopulation(): Promise<void> {
  const store = apiRequestAsyncLocalStorage.getStore();
  if (store === undefined) return;
  await notifyPopulationChanged({
    sql: store.sqlClient,
    now: () => store.clock.now(),
  });
}
