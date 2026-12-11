// @io-wall-ok network

import type { Logger } from '@pkgs/logger-shared-ts/logger';
import {
  createHubHost,
  type HubSocketData,
} from '@pkgs/pubsub-websocket-server-ts/hub-host';
import {
  HUB_PUBLISH_BATCH_PATH,
  HUB_PUBLISH_PATH,
} from '@pkgs/pubsub-websocket-server-ts/hub-http';

export const LOCAL_PUBSUB_HUB_PATH = '/__pubsub-hub';
export const LOCAL_PUBSUB_PUBLISH_PATH = `${LOCAL_PUBSUB_HUB_PATH}${HUB_PUBLISH_PATH}`;
export const LOCAL_PUBSUB_PUBLISH_BATCH_PATH = `${LOCAL_PUBSUB_HUB_PATH}${HUB_PUBLISH_BATCH_PATH}`;
export const LOCAL_PUBSUB_SERVICE_PATH = `${LOCAL_PUBSUB_HUB_PATH}/service`;
const SERVICE_TOKEN_HEADER = 'x-room-service-token';

export type { HubSocketData as PubSubSocketData };

export function createLocalPubSubHub(args: {
  readonly apiOrigin: string | undefined;
  readonly serviceToken: string;
  readonly createId: () => string;
  readonly logger: Logger;
  readonly upgradeHeader: string;
}) {
  const authorized = (request: Request): boolean => {
    const presented =
      request.headers.get(SERVICE_TOKEN_HEADER) ??
      new URL(request.url).searchParams.get('serviceToken');
    return args.serviceToken.length > 0 && presented === args.serviceToken;
  };
  const host = createHubHost({
    createId: args.createId,
    logger: args.logger,
    upgradeHeader: args.upgradeHeader,
    publishVia: async (request) => {
      const headers = new Headers(request.headers);
      headers.set(SERVICE_TOKEN_HEADER, args.serviceToken);
      const target = new URL(
        `${LOCAL_PUBSUB_HUB_PATH}${new URL(request.url).pathname}`,
        args.apiOrigin
      );
      const body = await request.text();
      return await fetch(
        new Request(target, { method: 'POST', headers, body })
      );
    },
  });
  return {
    namespace: host.namespace,
    takeUpgrade: host.takeUpgrade,
    open: host.open,
    message: host.message,
    close: host.close,
    admitService(request: Request): HubSocketData | null {
      return authorized(request) ? host.service() : null;
    },
    async publish(request: Request): Promise<Response> {
      if (!authorized(request)) return new Response(null, { status: 403 });
      return await host.publish(request);
    },
  };
}
