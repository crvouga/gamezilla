// @io-wall-ok network

import type { EdgeLatency, Lagged } from './edge-latency';
import { lagged, NO_EDGE_LATENCY } from './edge-latency';

export type Backend = {
  readonly id: string;
  readonly origin: string;
};

export type LoadBalancerHandle = {
  readonly origin: string;
  readonly port: number;
  stop(): Promise<void>;
};

function hashTopic(topic: string): number {
  let hash = 2166136261;
  for (let i = 0; i < topic.length; i += 1) {
    hash ^= topic.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

type Frame = string | ArrayBuffer;

type CloseNotice = {
  readonly code: number;
  readonly reason: string;
};

type ClientSocket = {
  send(data: Frame): void;
  close(code?: number, reason?: string): void;
};

type SocketPair = {
  readonly upstream: WebSocket;
  client: ClientSocket | null;
  earlyFrames: Frame[];
  earlyClose: CloseNotice | null;
  readonly toBackend: Lagged;
  readonly toPerson: Lagged;
};

const HOP_BY_HOP_UPGRADE_HEADERS = new Set([
  'connection',
  'host',
  'sec-websocket-accept',
  'sec-websocket-extensions',
  'sec-websocket-key',
  'sec-websocket-protocol',
  'sec-websocket-version',
  'upgrade',
]);

function isForwardableCloseCode(code: number): boolean {
  return (
    Number.isInteger(code) &&
    code >= 1000 &&
    code <= 4999 &&
    code !== 1004 &&
    code !== 1005 &&
    code !== 1006 &&
    code !== 1015
  );
}

function closeWithNotice(
  socket: { close(code?: number, reason?: string): void },
  code?: number,
  reason?: string
): void {
  if (code !== undefined && isForwardableCloseCode(code)) {
    socket.close(code, reason);
    return;
  }
  socket.close();
}

function forwardedUpgradeHeaders(
  request: Request,
  backendId: string
): Record<string, string> {
  const headers: Record<string, string> = { 'x-lb-backend': backendId };
  request.headers.forEach((value, key) => {
    if (!HOP_BY_HOP_UPGRADE_HEADERS.has(key.toLowerCase())) {
      headers[key] = value;
    }
  });
  return headers;
}

function constructUpstreamSocket(
  wsUrl: string,
  options: {
    readonly headers: Record<string, string>;
    readonly protocols?: readonly string[];
  }
): WebSocket {
  const created: unknown = Reflect.construct(WebSocket, [wsUrl, options]);
  if (!(created instanceof WebSocket)) {
    throw new Error('Failed to open upstream WebSocket');
  }
  return created;
}

function openUpstreamSocket(args: {
  readonly target: string;
  readonly request: Request;
  readonly backendId: string;
  readonly latency: EdgeLatency;
}): Promise<SocketPair | null> {
  const protocol = args.request.headers.get('sec-websocket-protocol');
  const headers = forwardedUpgradeHeaders(args.request, args.backendId);
  const wsUrl = args.target.replace(/^http/, 'ws');
  const options =
    protocol === null
      ? { headers }
      : { headers, protocols: protocol.split(',').map((p) => p.trim()) };
  const upstream = constructUpstreamSocket(wsUrl, options);
  upstream.binaryType = 'arraybuffer';
  const pair: SocketPair = {
    upstream,
    client: null,
    earlyFrames: [],
    earlyClose: null,
    toBackend: lagged(args.latency),
    toPerson: lagged(args.latency),
  };
  return attachUpstreamHandshake(upstream, pair);
}

function attachUpstreamHandshake(
  upstream: WebSocket,
  pair: SocketPair
): Promise<SocketPair | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: SocketPair | null): void => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    upstream.addEventListener('open', () => finish(pair));
    upstream.addEventListener('message', (event: MessageEvent) => {
      const data: Frame = event.data;
      if (pair.client === null) {
        pair.earlyFrames.push(data);
        return;
      }
      const client = pair.client;
      pair.toPerson.inOrder(() => client.send(data));
    });
    upstream.addEventListener('close', (event: CloseEvent) => {
      if (!settled) {
        finish(null);
        return;
      }
      const notice: CloseNotice = { code: event.code, reason: event.reason };
      if (pair.client === null) {
        pair.earlyClose = notice;
        return;
      }
      const client = pair.client;
      pair.toPerson.inOrder(() =>
        closeWithNotice(client, notice.code, notice.reason)
      );
    });
    upstream.addEventListener('error', () => {
      if (!settled) {
        finish(null);
        return;
      }
      if (pair.client === null) {
        pair.earlyClose = { code: 1006, reason: '' };
        return;
      }
      const client = pair.client;
      pair.toPerson.inOrder(() => client.close());
    });
  });
}

function authorityKey(url: URL, isUpgrade: boolean): string | null {
  if (
    url.pathname === '/api/pubsub' ||
    url.pathname.startsWith('/__pubsub-hub')
  )
    return 'pubsub-hub';
  if (isUpgrade || url.pathname === '/__room-service')
    return url.searchParams.get('topic') ?? '';
  return null;
}

function forwardUrl(backend: Backend, request: Request): string {
  const url = new URL(request.url);
  return `${backend.origin}${url.pathname}${url.search}`;
}

function copyBytes(bytes: Uint8Array): ArrayBuffer {
  return new Uint8Array(bytes).buffer;
}

function backendPicker(backends: readonly Backend[]): {
  next(): Backend;
  forTopic(topic: string): Backend;
} {
  let cursor = 0;
  return {
    next() {
      const backend = backends[cursor % backends.length];
      cursor += 1;
      if (backend === undefined) throw new Error('load balancer: no backends');
      return backend;
    },
    forTopic(topic) {
      const backend =
        backends[hashTopic(topic) % backends.length] ?? backends[0];
      if (backend === undefined) throw new Error('load balancer: no backends');
      return backend;
    },
  };
}

function socketHandlers(): Bun.WebSocketHandler<SocketPair> {
  return {
    open(ws) {
      const pair = ws.data;
      pair.client = ws;
      for (const frame of pair.earlyFrames) {
        pair.toPerson.inOrder(() => ws.send(frame));
      }
      pair.earlyFrames.length = 0;
      if (pair.earlyClose !== null) {
        const notice = pair.earlyClose;
        pair.earlyClose = null;
        pair.toPerson.inOrder(() =>
          closeWithNotice(ws, notice.code, notice.reason)
        );
      }
    },
    message(ws, message) {
      const payload: Frame =
        typeof message === 'string' ? message : copyBytes(message);
      ws.data.toBackend.inOrder(() => {
        if (ws.data.upstream.readyState === WebSocket.OPEN) {
          ws.data.upstream.send(payload);
        }
      });
    },
    close(ws, code, reason) {
      ws.data.toBackend.inOrder(() =>
        closeWithNotice(ws.data.upstream, code, reason)
      );
    },
  };
}

async function handleSocketUpgrade(args: {
  readonly server: Bun.Server<SocketPair>;
  readonly request: Request;
  readonly backend: Backend;
  readonly lag: Lagged;
  readonly latency: EdgeLatency;
}): Promise<Response | undefined> {
  await args.lag.after();
  const pair = await openUpstreamSocket({
    target: forwardUrl(args.backend, args.request),
    request: args.request,
    backendId: args.backend.id,
    latency: args.latency,
  });
  if (pair === null) {
    return new Response(null, {
      status: 502,
      headers: { 'x-lb-backend': args.backend.id },
    });
  }
  const headers: Record<string, string> = { 'x-lb-backend': args.backend.id };
  if (pair.upstream.protocol.length > 0) {
    headers['sec-websocket-protocol'] = pair.upstream.protocol;
  }
  if (args.server.upgrade(args.request, { data: pair, headers })) {
    return undefined;
  }
  pair.upstream.close();
  return new Response('upgrade failed', { status: 400 });
}

export function startLoadBalancer(args: {
  readonly port: number;
  readonly backends: readonly Backend[];
  readonly latency?: EdgeLatency;
}): LoadBalancerHandle {
  const latency = args.latency ?? NO_EDGE_LATENCY;
  const picker = backendPicker(args.backends);
  const lag = lagged(latency);

  const server = Bun.serve<SocketPair, string>({
    port: args.port,
    hostname: '127.0.0.1',
    idleTimeout: 60,
    async fetch(request, liveServer): Promise<Response | undefined> {
      const url = new URL(request.url);
      const isUpgrade =
        (request.headers.get('upgrade') ?? '').toLowerCase() === 'websocket';
      if (isUpgrade) {
        const backend = picker.forTopic(authorityKey(url, true) ?? '');
        return handleSocketUpgrade({
          server: liveServer,
          request,
          backend,
          lag,
          latency,
        });
      }
      const key = authorityKey(url, false);
      const backend = key === null ? picker.next() : picker.forTopic(key);
      const forwarded = new Request(forwardUrl(backend, request), request);
      forwarded.headers.set('x-lb-backend', backend.id);
      await lag.after();
      try {
        const response = await fetch(forwarded, { redirect: 'manual' });
        await lag.after();
        return response;
      } catch {
        return new Response(null, {
          status: 502,
          headers: { 'x-lb-backend': backend.id },
        });
      }
    },
    websocket: socketHandlers(),
  });

  return {
    origin: server.url.origin,
    port: Number(server.url.port),
    stop: () => server.stop(true),
  };
}
