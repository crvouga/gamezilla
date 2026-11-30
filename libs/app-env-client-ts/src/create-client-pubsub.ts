import { ClientConfigKey } from '@libs/app-config-shared-ts/client-config-keys';
import { parseClientConfigRows } from '@libs/app-config-shared-ts/parse-client-config';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { Logger } from '@pkgs/logger-shared-ts/logger';
import type { WebSocketPubSubCredentials } from '@pkgs/pubsub-websocket-shared-ts/create-websocket-pubsub';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type {
  GetFreshAuthToken,
  SyncClientAuth,
} from '@pkgs/sync-engine-client-ts/sync-http-client';
import type { Random } from '@pkgs/uuid-shared-ts/create-id';

export async function readPubSubUrlFromLocalDb(
  db: SqlClient
): Promise<string | null> {
  const rows = await db.query(sql<{
    id: string;
    value: unknown;
    deleted_at: string | null;
  }>`
    SELECT id, value, deleted_at
    FROM client_config
    WHERE id = ${ClientConfigKey.pubsubUrl}
      AND deleted_at IS NULL
    LIMIT 1
  `);
  const config = parseClientConfigRows(rows);
  const url = config.pubsub_url?.trim() ?? '';
  return url.length > 0 ? url : null;
}

/**
 * What a live-update connection needs: the hub's address (synced
 * `client_config.pubsub_url`) and who is connecting. The composition root
 * supplies the socket.
 */
export type ClientPubSubArgs = {
  readonly url: string;
  readonly credentials: WebSocketPubSubCredentials;
  readonly timers: Timers;
  readonly random: Random;
  readonly logger: Logger;
};

/**
 * The session the sync engine holds, as query parameters (a browser cannot
 * set headers on a WebSocket). After a connection that was never admitted
 * the session token is renewed, so an expired one does not keep failing.
 */
export function sessionPubSubCredentials(args: {
  readonly auth: SyncClientAuth;
  readonly getFreshAuthToken?: GetFreshAuthToken | undefined;
}): WebSocketPubSubCredentials {
  return async (fresh) => {
    const existing = fresh ? null : args.auth.getSessionToken();
    const token =
      existing !== null && existing.length > 0
        ? existing
        : ((await args.getFreshAuthToken?.({ skipCache: true })) ?? null);
    return {
      anonId: args.auth.getDeviceId() ?? '',
      ...(token !== null && token.length > 0 ? { token } : {}),
    };
  };
}

/**
 * The socket address for a synced live-update address: a path resolves
 * against the API origin the device talks to, on `ws:` / `wss:` to match.
 */
export function pubsubSocketUrl(synced: string, apiUrl: string): string {
  const url = new URL(synced, apiUrl);
  if (url.protocol === 'https:') url.protocol = 'wss:';
  if (url.protocol === 'http:') url.protocol = 'ws:';
  return url.toString();
}
