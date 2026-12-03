// @io-wall-ok clock timers network

import {
  nextOwnerPort,
  recordOwnerPort,
} from '@pkgs/dev-owner-server-ts/dev-owner-ports';

export type PortReservation = {
  readonly port: number;
  release(): Promise<void>;
};

export function reservePort(port = 0): PortReservation {
  const server = Bun.serve({
    port: port || nextOwnerPort(),
    hostname: '127.0.0.1',
    fetch: () => new Response('reserved', { status: 503 }),
  });
  recordOwnerPort(Number(server.url.port));
  let released = false;
  return {
    port: Number(server.url.port),
    async release() {
      if (released) return;
      released = true;
      await server.stop(true);
    },
  };
}

export function plannedPort(port: number): PortReservation {
  return { port, release: () => Promise.resolve() };
}

async function waitForResponse(args: {
  readonly url: string;
  readonly init?: RequestInit;
  readonly timeoutMs: number;
  readonly accept: (status: number) => boolean;
  readonly failOn?: (response: Response, body: string) => string | null;
}): Promise<void> {
  const deadline = Date.now() + args.timeoutMs;
  let last = 'no response';
  while (Date.now() < deadline) {
    let response: Response | null = null;
    try {
      response = await fetch(args.url, args.init);
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
    }
    if (response !== null) {
      if (args.accept(response.status)) return;
      const body = await response.text();
      const fatal = args.failOn?.(response, body) ?? null;
      if (fatal !== null) throw new Error(fatal);
      last = `HTTP ${String(response.status)} ${body}`;
    }
    await Bun.sleep(150);
  }
  throw new Error(`timed out waiting for ${args.url}: ${last}`);
}

export function waitForHttp(url: string, timeoutMs = 60_000): Promise<void> {
  return waitForResponse({ url, timeoutMs, accept: (status) => status < 500 });
}

export function waitForApiBooted(
  origin: string,
  timeoutMs = 90_000
): Promise<void> {
  return waitForResponse({
    url: `${origin}/api/query`,
    init: {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ queries: [] }),
    },
    timeoutMs,
    accept: (status) => status !== 503,
    failOn: (_response, body) =>
      body.includes('api misconfigured')
        ? `${origin} failed to boot: ${body}`
        : null,
  });
}
