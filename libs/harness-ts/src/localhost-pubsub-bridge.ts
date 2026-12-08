import type { RoomNamespace } from '@libs/app-root-shared-ts/env';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import {
  createHubHost,
  type HubSocketData,
} from '@pkgs/pubsub-websocket-server-ts/hub-host';
import type { Harness } from './create-harness';

export const PUBSUB_UPGRADE_HEADER = 'x-harness-pubsub-upgrade';

export type HarnessPubSubBridge = {
  readonly namespace: RoomNamespace;
  take(ticket: string): HubSocketData | undefined;
  open(
    data: HubSocketData,
    ws: { send(raw: string): void; close(code?: number, reason?: string): void }
  ): Promise<void>;
  message(
    data: HubSocketData,
    raw: string,
    ws: { send(raw: string): void; close(code?: number, reason?: string): void }
  ): Promise<void>;
  close(data: HubSocketData): Promise<void>;
  dispose(): void;
};

export function localhostPubSubBridge(harness: Harness): HarnessPubSubBridge {
  const host = createHubHost({
    createId: harness.server.createId,
    logger: createLogger({
      name: 'harness:localhost-pubsub',
      now: () => harness.clock.now(),
    }),
    upgradeHeader: PUBSUB_UPGRADE_HEADER,
  });
  const unsub = harness.pubSubBus.onPublish((topic, encoded) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(encoded);
    } catch {
      return;
    }
    void host.publishDirect(topic, parsed);
  });
  return {
    namespace: host.namespace,
    take: (ticket) => host.takeUpgrade(ticket),
    open: (data, ws) => host.open(data, ws),
    message: (data, raw, ws) => host.message(data, raw, ws),
    close: (data) => host.close(data),
    dispose() {
      unsub();
    },
  };
}
