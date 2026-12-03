import {
  OBSERVATORY_FRAME_SOURCE,
  OBSERVATORY_TOPIC,
} from '@libs/observatory-shared-ts/live-session';
import { observatoryLiveSessions } from '@libs/observatory-shared-ts/tables';
import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { notifyChannels } from '@pkgs/sync-engine-server-ts/notify-channels';

export type ObservatoryWake = {
  readonly pubsub: PubSub;
  readonly sql: SqlClient;
  readonly now: () => number;
};

export const PRESENCE_TABLES: readonly string[] = [
  observatoryLiveSessions.name,
];
export const FRAME_TABLES: readonly string[] = [OBSERVATORY_FRAME_SOURCE];

function wakeObservers(
  wake: ObservatoryWake,
  tables: readonly string[]
): Promise<void> {
  return notifyChannels({
    ...wake,
    topics: [OBSERVATORY_TOPIC],
    tables,
    label: 'observatory-live',
  });
}

export function presenceWake(wake: ObservatoryWake): () => Promise<void> {
  return () => wakeObservers(wake, PRESENCE_TABLES);
}

export function frameWake(wake: ObservatoryWake): () => Promise<void> {
  return () => wakeObservers(wake, FRAME_TABLES);
}
