import type { ApiWorkerEnv } from '@libs/app-root-shared-ts/env';
import { TopicHub } from '@libs/pubsub-server-ts/topic-hub';
import { verifyTopicAccess } from '@libs/pubsub-server-ts/verify-topic-access';
import { PAYLOAD_MAX_BYTES } from '@pkgs/pubsub-root-shared-ts/payload';

export class TopicObject {
  private readonly hub: TopicHub;
  constructor(
    private readonly state: DurableObjectState,
    private readonly env: ApiWorkerEnv,
    private readonly now: () => number
  ) {
    this.hub = new TopicHub(() => state.getWebSockets(), now);
  }

  async fetch(request: Request): Promise<Response> {
    if (request.method === 'POST') {
      const text = await request.text();
      if (new TextEncoder().encode(text).byteLength > PAYLOAD_MAX_BYTES)
        return new Response(null, { status: 413 });
      try {
        this.hub.publish(JSON.parse(text));
      } catch {
        return new Response(null, { status: 400 });
      }
      return new Response(null, { status: 204 });
    }
    if (
      request.method !== 'GET' ||
      request.headers.get('upgrade')?.toLowerCase() !== 'websocket'
    )
      return new Response(null, { status: 426 });
    const topic = new URL(request.url).searchParams.get('topic') ?? '';
    const protocols = (request.headers.get('sec-websocket-protocol') ?? '')
      .split(',')
      .map((value) => value.trim());
    const token =
      protocols.find((value) => value.startsWith('auth.'))?.slice(5) ?? '';
    const secret = this.env['EMQX_JWT_SECRET'];
    if (
      !protocols.includes('pubsub') ||
      typeof secret !== 'string' ||
      secret.length === 0
    )
      return new Response(null, { status: 401 });
    try {
      const access = await verifyTopicAccess({
        token,
        topic,
        secret,
        now: this.now,
      });
      const pair = new WebSocketPair();
      pair[1].serializeAttachment(access);
      this.state.acceptWebSocket(pair[1]);
      await this.scheduleExpiry();
      return new Response(null, {
        status: 101,
        webSocket: pair[0],
        headers: { 'sec-websocket-protocol': 'pubsub' },
      });
    } catch {
      return new Response(null, { status: 401 });
    }
  }

  webSocketMessage(socket: WebSocket, message: string | ArrayBuffer): void {
    this.hub.receive(socket, message);
  }

  webSocketClose(socket: WebSocket, code: number, reason: string): void {
    socket.close(code, reason);
  }

  webSocketError(socket: WebSocket): void {
    socket.close(1011, 'Reconnect to resume realtime');
  }

  async alarm(): Promise<void> {
    await this.scheduleExpiry();
  }

  private async scheduleExpiry(): Promise<void> {
    const expiry = this.hub.nextExpiry();
    if (expiry !== null) await this.state.storage.setAlarm(expiry);
  }
}

/** Only upgrades are public; POST publishes can reach a topic only through its binding. */
export function forwardTopicUpgrade(
  request: Request,
  env: ApiWorkerEnv
): Promise<Response> {
  if (request.method !== 'GET')
    return Promise.resolve(new Response(null, { status: 405 }));
  const topic = new URL(request.url).searchParams.get('topic') ?? '';
  if (!/^[a-z0-9_-]+(:[A-Za-z0-9_-]+)*$/.test(topic) || topic.length > 128)
    return Promise.resolve(new Response(null, { status: 400 }));
  if (env.TOPIC === undefined)
    return Promise.resolve(new Response(null, { status: 503 }));
  return env.TOPIC.get(env.TOPIC.idFromName(topic)).fetch(request);
}
