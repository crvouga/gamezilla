import { Assert } from '@pkgs/assert-root-shared-ts/assert';
import type { ResolvedAdapterConfig } from '@pkgs/room-adapter-durable-object-shared-ts/adapter-base-types';
import type { RoomSocketAttachment } from '@pkgs/room-adapter-durable-object-shared-ts/socket-attachment';
import { readRoomSocketAttachment } from '@pkgs/room-adapter-durable-object-shared-ts/socket-attachment';
import type { DurableObjectInstanceState } from '@pkgs/room-adapter-durable-object-shared-ts/types';
import type { RoomServer } from '@pkgs/room-root-server-ts/room-server';
import type {
  RoomCommandPayload,
  RoomEvent,
  RoomModuleName,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';

const crash: Assert = Assert.crash();

export const WS_CLOSE_SESSION_LOST = 1011;

export type WsMeta<Identity> = {
  readonly id: string;
  readonly identity: Identity;
  readonly clientId: string;
  readonly identityRaw: string;
  readonly moduleName: RoomModuleName;
  readonly topic: string;
  readonly traceparent: string | null;
};

type RestoreDeps<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
  Identity,
  Env,
> = {
  ctx: DurableObjectInstanceState;
  config: ResolvedAdapterConfig<S, C, E, Identity, Env>;
  servers: Map<RoomModuleName, RoomServer<S, C, E, Identity>>;
  wsMeta: WeakMap<WebSocket, WsMeta<Identity>>;
  createServerLocked: (
    topic: string,
    moduleName: RoomModuleName
  ) => Promise<RoomServer<S, C, E, Identity>>;
  sendJson: (ws: WebSocket, payload: unknown) => void;
};

export async function restoreOneSocket<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
  Identity,
  Env,
>(deps: RestoreDeps<S, C, E, Identity, Env>, ws: WebSocket): Promise<void> {
  const attachment = readRoomSocketAttachment(ws);
  if (attachment === null) {
    ws.close(WS_CLOSE_SESSION_LOST, 'missing socket attachment');
    return;
  }
  const identity = deps.config.parseIdentity(attachment.identityRaw);
  if (identity === null) {
    ws.close(WS_CLOSE_SESSION_LOST, 'unparseable identity after hibernation');
    return;
  }
  await attachRestoredSocket(deps, ws, attachment, identity);
}

async function attachRestoredSocket<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
  Identity,
  Env,
>(
  deps: RestoreDeps<S, C, E, Identity, Env>,
  ws: WebSocket,
  attachment: RoomSocketAttachment,
  identity: Identity
): Promise<void> {
  const { connId, clientId, moduleName, topic, identityRaw } = attachment;
  const server = await deps.createServerLocked(topic, moduleName);
  crash.ok(
    server.topic === topic,
    'RoomServer topic drifted while restoring hibernated socket',
    { existing: server.topic, requested: topic, moduleName }
  );
  deps.wsMeta.set(ws, {
    id: connId,
    identity,
    identityRaw,
    clientId,
    moduleName,
    topic,
    traceparent: attachment.traceparent,
  });
  if (!server.hasConnection(connId)) {
    server.registerConnection(
      connId,
      (msg) => deps.sendJson(ws, msg),
      { id: identityRaw, clientId },
      { silent: true, grants: attachment.grants }
    );
  }
}

export async function restoreHibernatedSockets<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
  Identity,
  Env,
>(deps: RestoreDeps<S, C, E, Identity, Env>): Promise<void> {
  const sockets = deps.ctx.getWebSockets();
  for (const ws of sockets) {
    await restoreOneSocket(deps, ws);
  }
  const seen = new Set<RoomServer<S, C, E, Identity>>();
  for (const server of deps.servers.values()) {
    if (seen.has(server)) continue;
    seen.add(server);
    server.broadcastRoster();
  }
}
