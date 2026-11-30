// @io-wall-ok — the localhost stack's pub/sub hub, inside an API instance.

import type { Logger } from '@pkgs/logger-shared-ts/logger';
import {
  createHubHost,
  type HubSocketData,
} from '@pkgs/pubsub-websocket-server-ts/hub-host';
import { HUB_PUBLISH_PATH } from '@pkgs/pubsub-websocket-server-ts/hub-http';

/**
 * Where the stack's one hub answers: the balancer sends every pub/sub socket
 * and every one of these to the same API instance, as `idFromName` sends
 * them to one Durable Object in production.
 */
export const LOCAL_PUBSUB_HUB_PATH = '/__pubsub-hub';
export const LOCAL_PUBSUB_PUBLISH_PATH = `${LOCAL_PUBSUB_HUB_PATH}${HUB_PUBLISH_PATH}`;
/** A stack fixture's service connection, which hears every topic. */
export const LOCAL_PUBSUB_SERVICE_PATH = `${LOCAL_PUBSUB_HUB_PATH}/service`;
const SERVICE_TOKEN_HEADER = 'x-room-service-token';

export type { HubSocketData as PubSubSocketData };

/**
 * The hub a Durable Object holds in production, held by this process. A
 * publish the Worker handler makes here goes through the balancer to the
 * instance holding the sockets, which may be this one.
 */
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
      const target = new URL(LOCAL_PUBSUB_PUBLISH_PATH, args.apiOrigin);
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
    /** A stack fixture's connection to every topic; null when refused. */
    admitService(request: Request): HubSocketData | null {
      return authorized(request) ? host.service() : null;
    },
    /** `POST /__pubsub-hub/publish`, from any instance of the stack. */
    async publish(request: Request): Promise<Response> {
      if (!authorized(request)) return new Response(null, { status: 403 });
      return await host.publish(request);
    },
  };
}
