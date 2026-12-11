import { Assert } from '@pkgs/assert-root-shared-ts/assert';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { ATTR } from '@pkgs/observability-root-shared-ts/attributes';
import { serializeTraceContext } from '@pkgs/observability-root-shared-ts/correlation';
import { bindIdentity } from '@pkgs/observability-root-shared-ts/identity-scope';
import { recordStructuredError } from '@pkgs/observability-root-shared-ts/log';
import { withSpan } from '@pkgs/observability-root-shared-ts/span';
import type { ResolvedAdapterConfig } from '@pkgs/room-adapter-durable-object-shared-ts/adapter-base-types';
import {
  DoAlarmHub,
  openDoModuleSchedule,
} from '@pkgs/room-adapter-durable-object-shared-ts/do-schedule';
import {
  readRoomSocketAttachment,
  writeRoomSocketAttachment,
} from '@pkgs/room-adapter-durable-object-shared-ts/socket-attachment';
import { roomDoKeyNs } from '@pkgs/room-adapter-durable-object-shared-ts/storage-keys';
import type {
  DurableObjectInstance,
  DurableObjectInstanceState,
  WebSocketUpgradeResponseInit,
} from '@pkgs/room-adapter-durable-object-shared-ts/types';
import { newWebSocketPair } from '@pkgs/room-adapter-durable-object-shared-ts/types';
import { decodeRoomGrants } from '@pkgs/room-root-server-ts/grants-header';
import { handleRoomService } from '@pkgs/room-root-server-ts/handle-room-service';
import { RoomServer } from '@pkgs/room-root-server-ts/room-server';
import { exceedsClientFrameLimit } from '@pkgs/room-root-shared-ts/bounds';
import { isReservedRoomIdentity } from '@pkgs/room-root-shared-ts/service-identity';
import type {
  RoomCommandPayload,
  RoomEvent,
  RoomModuleName,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';
import { parseRoomModuleName } from '@pkgs/room-root-shared-ts/types';
import {
  encodeServerFrame,
  isRealtimeClientFrame,
} from '@pkgs/room-root-shared-ts/wire';
import type { WsMeta } from './hibernation-restore';
import {
  restoreHibernatedSockets,
  WS_CLOSE_SESSION_LOST,
} from './hibernation-restore';
import {
  observeRoomError,
  observeRoomLiveError,
  observeRoomMessage,
  observeRoomUpgrade,
} from './observability';
import { installPingAutoResponse } from './ping-auto-response';

const crash: Assert = Assert.crash();

const WS_CLOSE = {
  invalidFrame: 1003,
  frameTooLarge: 1009,
  sessionLost: WS_CLOSE_SESSION_LOST,
  sessionTakenOver: 4000,
} as const;

const LOGGER_NAME = 'room-adapter-durable-object';

function errorResponse(status: number, error: string): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

type AdapterConfig<S extends RoomState, Env> = ResolvedAdapterConfig<
  S,
  RoomCommandPayload,
  RoomEvent,
  string,
  Env
>;

type AdapterServer<S extends RoomState> = RoomServer<
  S,
  RoomCommandPayload,
  RoomEvent,
  string
>;

type AcceptUpgradeArgs<S extends RoomState> = {
  server: AdapterServer<S>;
  identity: string;
  identityRaw: string;
  clientId: string;
  grants: readonly string[];
  moduleName: RoomModuleName;
  topic: string;
};

export class RoomDurableObjectAdapterBase<S extends RoomState, Env>
  implements DurableObjectInstance
{
  protected readonly ctx: DurableObjectInstanceState;
  readonly _env: Env;
  private readonly config: AdapterConfig<S, Env>;
  private readonly servers = new Map<RoomModuleName, AdapterServer<S>>();
  private readonly scheduleFire = new Map<
    RoomModuleName,
    () => Promise<void>
  >();
  private readonly alarmHub: DoAlarmHub;
  private readonly wsMeta = new WeakMap<WebSocket, WsMeta<string>>();
  private restored = false;
  private readonly telemetry;

  constructor(
    ctx: DurableObjectInstanceState,
    env: Env,
    config: AdapterConfig<S, Env>
  ) {
    this.ctx = ctx;
    this._env = env;
    this.config = config;
    this.alarmHub = new DoAlarmHub(ctx.storage, [
      ...config.modulesByName.keys(),
    ]);
    this.telemetry = config.telemetry(env);
    installPingAutoResponse(ctx);
  }

  async alarm(): Promise<void> {
    try {
      await withSpan(
        'room.alarm',
        async () => {
          await this.ensureRestored();
          await this.ensureServersForPendingAlarms();
          for (const fire of this.scheduleFire.values()) {
            await fire();
          }
        },
        { [ATTR.CODE_FUNCTION_NAME]: 'alarm' }
      );
    } finally {
      this.flushTelemetry();
    }
  }

  private async ensureServersForPendingAlarms(): Promise<void> {
    for (const moduleName of this.config.modulesByName.keys()) {
      if (this.servers.has(moduleName)) continue;
      const ns = roomDoKeyNs(moduleName);
      const topic = await this.ctx.storage.get<string>(ns.topic);
      if (typeof topic !== 'string' || topic.length === 0) continue;
      const pending = await this.ctx.storage.list({
        prefix: ns.schedulePrefix,
        limit: 1,
      });
      if (pending.size === 0) continue;
      await this.getOrCreateServer(topic, moduleName);
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    try {
      if (
        url.pathname === '/room-service' &&
        this.config.serviceIdentity !== null
      ) {
        await this.ensureRestored();
        const name = this.parseModuleQuery(url);
        if (name instanceof Response) return name;
        const topic = url.searchParams.get('topic') ?? '';
        if (topic.length === 0) return errorResponse(400, 'missing topic');
        return await handleRoomService(
          request,
          await this.getOrCreateServer(topic, name),
          {
            identity: this.config.serviceIdentity,
            disconnect: (identity) => {
              for (const socket of this.ctx.getWebSockets(String(name))) {
                const attached = readRoomSocketAttachment(socket);
                if (identity !== null && attached?.identityRaw !== identity)
                  continue;
                if (attached !== null)
                  writeRoomSocketAttachment(socket, {
                    ...attached,
                    identityRaw: 'withdrawn',
                    grants: [],
                    traceparent: null,
                  });
                this.wsMeta.delete(socket);
                socket.close(4001, 'Space access ended');
              }
            },
          }
        );
      }
      return await observeRoomUpgrade(
        request,
        {
          moduleName: url.searchParams.get('module')?.trim() ?? '',
          topic: url.searchParams.get('topic')?.trim() ?? '',
        },
        () => this.handleUpgrade(request, url)
      );
    } finally {
      this.flushTelemetry();
    }
  }

  private async handleUpgrade(request: Request, url: URL): Promise<Response> {
    await this.ensureRestored();
    const topic = url.searchParams.get('topic')?.trim() ?? '';
    if (topic.length === 0) return errorResponse(400, 'missing topic');
    const moduleName = this.parseModuleQuery(url);
    if (moduleName instanceof Response) return moduleName;
    if (request.headers.get('Upgrade') !== 'websocket') {
      return errorResponse(426, 'expected WebSocket upgrade');
    }
    const auth = this.parseUpgradeIdentity(request);
    if (auth instanceof Response) return auth;
    bindIdentity({ userId: auth.identityRaw });
    const server = await this.getOrCreateServer(topic, moduleName);
    return this.acceptUpgrade({
      server,
      identity: auth.identity,
      identityRaw: auth.identityRaw,
      clientId: this.resolveClientId(request),
      grants: decodeRoomGrants(request.headers.get(this.config.grantsHeader)),
      moduleName,
      topic,
    });
  }

  private parseUpgradeIdentity(
    request: Request
  ): { identity: string; identityRaw: string } | Response {
    const identityRaw =
      request.headers.get(this.config.identityHeader)?.trim() ?? '';
    const identity = this.config.parseIdentity(identityRaw);
    if (identity === null) {
      return errorResponse(401, 'missing or invalid identity header');
    }
    if (isReservedRoomIdentity(identityRaw)) {
      return errorResponse(403, 'identity is reserved for the room itself');
    }
    return { identity, identityRaw };
  }

  private resolveClientId(request: Request): string {
    const header =
      request.headers.get(this.config.clientIdHeader)?.trim() ?? '';
    return header.length > 0 ? header : this.config.createId();
  }

  async webSocketMessage(
    ws: WebSocket,
    message: string | ArrayBuffer
  ): Promise<void> {
    let observed = true;
    try {
      await this.ensureRestored();
      const routed = this.routeSocket(ws);
      if (routed === null) return;
      const { server, meta } = routed;
      const text =
        typeof message === 'string' ? message : utf8Decoder.decode(message);
      const realtime = exceedsClientFrameLimit(text)
        ? null
        : parseJsonOrNull(text);
      if (isRealtimeClientFrame(realtime)) {
        observed = false;
        try {
          await server.handleClientMessage(meta.id, meta.identity, realtime);
        } catch (error: unknown) {
          observed = true;
          recordSocketFailure(error, 'message');
          throw error;
        }
        return;
      }
      await observeRoomMessage(
        meta,
        utf8Encoder.encode(text).byteLength,
        async (span) => {
          if (exceedsClientFrameLimit(text)) {
            span.setAttribute(ATTR.APP_ROOM_OUTCOME, 'frame_too_large');
            ws.close(WS_CLOSE.frameTooLarge, 'frame too large');
            return;
          }
          const parsed = parseJsonOrNull(text);
          if (parsed === null) {
            span.setAttribute(ATTR.APP_ROOM_OUTCOME, 'invalid_frame');
            ws.close(WS_CLOSE.invalidFrame, 'invalid JSON frame');
            return;
          }
          await server.handleClientMessage(meta.id, meta.identity, parsed);
          span.setAttribute(ATTR.APP_ROOM_OUTCOME, 'accepted');
        }
      );
    } finally {
      if (observed) this.flushTelemetry();
    }
  }

  async webSocketError(ws: WebSocket, error: unknown): Promise<void> {
    try {
      await this.ensureRestored();
      const routed = this.routeSocket(ws);
      if (routed === null) return;
      const { server, meta } = routed;
      await observeRoomError(meta, error, () => {
        server.unregisterConnection(meta.id);
      });
    } finally {
      this.flushTelemetry();
    }
  }

  webSocketClose(ws: WebSocket): void {
    const meta = this.wsMeta.get(ws);
    if (meta === undefined) return;
    this.servers.get(meta.moduleName)?.unregisterConnection(meta.id);
  }

  private async ensureRestored(): Promise<void> {
    if (this.restored) return;
    await this.ctx.blockConcurrencyWhile(async () => {
      if (this.restored) return;
      await this.config.ready();
      await restoreHibernatedSockets({
        ctx: this.ctx,
        config: this.config,
        servers: this.servers,
        wsMeta: this.wsMeta,
        createServerLocked: (topic, moduleName) =>
          this.createServerLocked(topic, moduleName),
        sendJson,
      });
      this.restored = true;
    });
  }

  private routeSocket(
    ws: WebSocket
  ): { server: AdapterServer<S>; meta: WsMeta<string> } | null {
    const meta = this.wsMeta.get(ws);
    if (meta === undefined) {
      ws.close(WS_CLOSE.sessionLost, 'socket lost adapter routing state');
      return null;
    }
    const server = this.servers.get(meta.moduleName);
    crash.ok(
      server !== undefined,
      'RoomServer missing for routed socket — module was deregistered after upgrade',
      { moduleName: meta.moduleName }
    );
    return { server, meta };
  }

  private parseModuleQuery(url: URL): RoomModuleName | Response {
    const raw = url.searchParams.get('module')?.trim() ?? '';
    if (raw.length === 0) return errorResponse(400, 'missing module');
    const name = parseRoomModuleName(raw);
    if (name === null) return errorResponse(400, `invalid module: ${raw}`);
    if (!this.config.modulesByName.has(name))
      return errorResponse(400, `unknown module: ${raw}`);
    return name;
  }

  private async createServerLocked(
    topic: string,
    moduleName: RoomModuleName
  ): Promise<AdapterServer<S>> {
    const existing = this.servers.get(moduleName);
    if (existing !== undefined) {
      crash.ok(
        existing.topic === topic,
        'RoomServer topic drifted within a DO instance — gateway must key DO id by topic',
        { existing: existing.topic, requested: topic, moduleName }
      );
      return existing;
    }
    const moduleImpl = this.config.modulesByName.get(moduleName);
    crash.ok(
      moduleImpl !== undefined,
      'module disappeared between parseModuleQuery and createServerLocked',
      { moduleName }
    );
    const storage = this.config.createStorage(this.ctx, this._env, moduleName);
    let server: AdapterServer<S> | undefined;
    const schedule = await openDoModuleSchedule({
      storage: this.ctx.storage,
      moduleName,
      clock: this.config.clock,
      createId: this.config.createId,
      hub: this.alarmHub,
      topic,
      injectCommand: (cmd) =>
        present(server, 'room server').injectCommand({
          id: cmd.id,
          payload: cmd.payload,
          identity: cmd.identity,
        }),
    });
    server = new RoomServer({
      topic,
      module: moduleImpl,
      readRoom: this.config.readRoom?.bind(null, this._env),
      storage,
      clock: this.config.clock,
      ...(this.config.timers === undefined
        ? {}
        : { timers: this.config.timers }),
      onError: (error) => this.reportLiveError(error, moduleName),
      ...(this.config.authorize === undefined
        ? {}
        : { authorize: this.config.authorize }),
      effectHandlers: [schedule.handler, ...this.config.effectHandlers],
    });
    await server.hydrateFromStorage();
    await this.ctx.storage.put(roomDoKeyNs(moduleName).topic, topic);
    this.servers.set(moduleName, server);
    this.scheduleFire.set(moduleName, schedule.fireDue);
    return server;
  }

  private reportLiveError(error: unknown, moduleName: RoomModuleName): void {
    this.ctx.waitUntil(
      observeRoomLiveError(error, moduleName).finally(
        this.flushTelemetry.bind(this)
      )
    );
  }

  private async getOrCreateServer(
    topic: string,
    moduleName: RoomModuleName
  ): Promise<AdapterServer<S>> {
    return await this.ctx.blockConcurrencyWhile(() =>
      this.createServerLocked(topic, moduleName)
    );
  }

  private acceptUpgrade(args: AcceptUpgradeArgs<S>): Response {
    const { server, identity, identityRaw, clientId, moduleName, topic } = args;
    const { grants } = args;
    this.supersedeActorSession(server, identityRaw, clientId);
    const [client, serverWs] = newWebSocketPair();
    const connId = this.config.createId();
    const traceparent = serializeTraceContext() ?? null;
    this.wsMeta.set(serverWs, {
      id: connId,
      identity,
      identityRaw,
      clientId,
      moduleName,
      topic,
      traceparent,
    });
    writeRoomSocketAttachment(serverWs, {
      connId,
      identityRaw,
      clientId,
      moduleName,
      topic,
      traceparent,
      grants,
    });
    server.registerConnection(
      connId,
      (msg) => sendJson(serverWs, msg),
      { id: identityRaw, clientId },
      { grants }
    );
    this.ctx.acceptWebSocket(serverWs, [connId, moduleName]);
    const init: WebSocketUpgradeResponseInit = {
      status: 101,
      webSocket: client,
    };
    return new Response(null, init);
  }

  private flushTelemetry(): void {
    this.telemetry.flushWith(this.ctx.waitUntil.bind(this.ctx));
  }

  private supersedeActorSession(
    server: AdapterServer<S>,
    identityRaw: string,
    clientId: string
  ): void {
    const staleIds = server.connectionIdsForActor(identityRaw, clientId);
    for (const connId of staleIds) {
      for (const ws of this.ctx.getWebSockets(connId)) {
        const meta = this.wsMeta.get(ws);
        if (meta === undefined || meta.id !== connId) continue;
        try {
          ws.close(WS_CLOSE.sessionTakenOver, 'session taken over');
        } catch (error: unknown) {
          recordSocketFailure(error, 'supersede');
        }
      }
      server.unregisterConnection(connId);
    }
  }
}

const utf8Decoder = new TextDecoder();
const utf8Encoder = new TextEncoder();

function parseJsonOrNull(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function recordSocketFailure(error: unknown, operation: string): void {
  recordStructuredError(
    error instanceof Error ? error : new Error(String(error)),
    `${LOGGER_NAME}.${operation}`
  );
}

function sendJson(ws: WebSocket, payload: unknown): void {
  try {
    ws.send(encodeServerFrame(payload));
  } catch (error: unknown) {
    recordSocketFailure(error, 'send');
  }
}
