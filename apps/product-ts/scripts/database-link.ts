// @io-wall-ok clock timers network

import net from 'node:net';
import {
  CANCEL_REQUEST,
  createFrameReader,
  type Frame,
  type FrameReader,
  fatalPoolError,
  GSS_REQUEST,
  IDLE,
  SSL_ACCEPTED,
  SSL_REQUEST,
  statementOf,
  TAG,
} from './postgres-frames';

export type DatabaseLinkOptions = {
  readonly upstreamUrl: string;
  readonly sessions: number;
  readonly roundTripMs: number;
  readonly waitMs: number;
  readonly port?: number;
  readonly statementSample?: number;
};

export type ConnectionBill = {
  readonly id: number;
  readonly roundTrips: number;
  readonly heldMs: number;
  readonly longestHoldMs: number;
  readonly longestHoldRoundTrips: number;
  readonly waitedMs: number;
  readonly refused: boolean;
  readonly statements: readonly string[];
};

export type DatabaseLinkSummary = {
  readonly connections: number;
  readonly peakSessions: number;
  readonly refused: number;
  readonly bills: readonly ConnectionBill[];
};

export type DatabaseLink = {
  readonly url: string;
  readonly port: number;
  summary(): DatabaseLinkSummary;
  stop(): Promise<void>;
};

const STATEMENT_SAMPLE = 8;
const STATEMENT_CHARS = 90;
const SESSION_STATEMENT =
  /^\s*(SET\b|SHOW\b|SELECT current_schema|BEGIN\b|COMMIT\b|ROLLBACK\b|SAVEPOINT\b|RELEASE\b)/i;

type SessionPool = {
  tryTake(): boolean;
  release(): void;
  enqueue(resume: () => boolean): void;
  forget(resume: () => boolean): void;
  peak(): number;
};

function createSessionPool(sessions: number): SessionPool {
  let inUse = 0;
  let peak = 0;
  const waiting: Array<() => boolean> = [];
  const wake = (): void => {
    const queued = waiting.length;
    for (
      let woken = 0;
      woken < queued && waiting.length > 0 && inUse < sessions;
      woken++
    )
      waiting.shift()?.();
  };
  return {
    tryTake() {
      if (inUse >= sessions) return false;
      inUse += 1;
      peak = Math.max(peak, inUse);
      return true;
    },
    release() {
      inUse -= 1;
      wake();
    },
    enqueue: (resume) => void waiting.push(resume),
    forget(resume) {
      const at = waiting.indexOf(resume);
      if (at >= 0) waiting.splice(at, 1);
    },
    peak: () => peak,
  };
}

type LinkConnectionArgs = {
  readonly id: number;
  readonly client: net.Socket;
  readonly upstream: net.Socket;
  readonly pool: SessionPool;
  readonly options: DatabaseLinkOptions;
  readonly now: () => number;
};

class LinkConnection {
  private readonly clientReader: FrameReader = createFrameReader(true);
  private readonly serverReader: FrameReader = createFrameReader(false);
  private readonly outbox: Frame[] = [];
  private ready = false;
  private holding = false;
  private closed = false;
  private blind = false;
  private holdSince = 0;
  private waitSince: number | null = null;
  private waitTimer: ReturnType<typeof setTimeout> | null = null;
  private roundTrips = 0;
  private heldMs = 0;
  private longestHoldMs = 0;
  private holdRoundTrips = 0;
  private longestHoldRoundTrips = 0;
  private waitedMs = 0;
  private refused = false;
  private readonly statements: string[] = [];
  private readonly resume: () => boolean;

  constructor(private readonly args: LinkConnectionArgs) {
    const { client, upstream } = args;
    this.resume = () => this.takeAndPump();
    client.on('data', (chunk) => this.fromClient(chunk));
    upstream.on('data', (chunk) => this.fromServer(chunk));
    for (const socket of [client, upstream]) {
      socket.on('close', () => this.close());
      socket.on('error', () => this.close());
    }
  }

  bill(): ConnectionBill {
    return {
      id: this.args.id,
      roundTrips: this.roundTrips,
      heldMs: this.heldMs,
      longestHoldMs: this.longestHoldMs,
      longestHoldRoundTrips: this.longestHoldRoundTrips,
      waitedMs: this.waitedMs,
      refused: this.refused,
      statements: this.statements,
    };
  }

  private later(action: () => void): void {
    const half = this.args.options.roundTripMs / 2;
    if (half <= 0) action();
    else setTimeout(action, half);
  }

  private fromClient(chunk: Buffer): void {
    if (this.blind) {
      this.later(() => this.args.upstream.write(chunk));
      return;
    }
    for (const frame of this.clientReader.push(chunk)) {
      if (frame.tag === null && frame.bytes.length >= 8) {
        const code = frame.bytes.readInt32BE(4);
        if (code === SSL_REQUEST || code === GSS_REQUEST)
          this.serverReader.expectRaw(1);
        if (code === CANCEL_REQUEST) this.blind = true;
      }
      this.later(() => this.arrive(frame));
    }
  }

  private arrive(frame: Frame): void {
    if (this.closed) return;
    this.outbox.push(frame);
    this.pump();
  }

  private pump(): void {
    const queued = this.outbox.length;
    for (let sent = 0; sent < queued; sent++) {
      const next = this.outbox[0];
      if (this.closed || next === undefined) return;
      const needsSession = this.ready && next.tag !== TAG.terminate;
      if (needsSession && !this.holding && !this.takeSession()) return;
      this.outbox.shift();
      this.forward(next);
    }
  }

  private forward(frame: Frame): void {
    if (frame.tag === TAG.query || frame.tag === TAG.sync) {
      this.roundTrips += 1;
      this.holdRoundTrips += 1;
    }
    this.sample(frame);
    this.args.upstream.write(frame.bytes);
  }

  private sample(frame: Frame): void {
    const statement = statementOf(frame);
    const keep = this.args.options.statementSample ?? STATEMENT_SAMPLE;
    if (
      statement !== null &&
      !SESSION_STATEMENT.test(statement) &&
      this.statements.length < keep
    )
      this.statements.push(
        statement.replace(/\s+/g, ' ').slice(0, STATEMENT_CHARS)
      );
  }

  private takeSession(): boolean {
    if (this.args.pool.tryTake()) {
      this.beginHold();
      return true;
    }
    if (this.waitSince === null) {
      this.waitSince = this.args.now();
      this.args.pool.enqueue(this.resume);
      this.waitTimer = setTimeout(
        () => this.refuse(),
        this.args.options.waitMs
      );
    }
    return false;
  }

  private takeAndPump(): boolean {
    if (this.closed || !this.args.pool.tryTake()) return false;
    this.beginHold();
    this.pump();
    return true;
  }

  private beginHold(): void {
    this.holding = true;
    this.holdSince = this.args.now();
    if (this.waitSince !== null) {
      this.waitedMs += this.holdSince - this.waitSince;
      this.waitSince = null;
    }
    if (this.waitTimer !== null) clearTimeout(this.waitTimer);
    this.waitTimer = null;
  }

  private endHold(): void {
    if (!this.holding) return;
    this.holding = false;
    const held = this.args.now() - this.holdSince;
    this.heldMs += held;
    this.longestHoldMs = Math.max(this.longestHoldMs, held);
    this.longestHoldRoundTrips = Math.max(
      this.longestHoldRoundTrips,
      this.holdRoundTrips
    );
    this.holdRoundTrips = 0;
    this.args.pool.release();
  }

  private refuse(): void {
    if (this.closed) return;
    this.refused = true;
    this.args.pool.forget(this.resume);
    if (this.waitSince !== null)
      this.waitedMs += this.args.now() - this.waitSince;
    this.waitSince = null;
    this.args.client.write(
      fatalPoolError('Timed out while waiting for an open slot in the pool.')
    );
    this.close();
  }

  private fromServer(chunk: Buffer): void {
    if (this.blind) {
      this.later(() => this.args.client.write(chunk));
      return;
    }
    for (const frame of this.serverReader.push(chunk)) {
      if (frame.tag === TAG.readyForQuery && frame.bytes.length >= 6) {
        this.ready = true;
        if (frame.bytes[5] === IDLE) this.endHold();
      }
      if (frame.tag === null && frame.bytes[0] === SSL_ACCEPTED)
        this.blind = true;
      this.later(() => {
        if (!this.closed) this.args.client.write(frame.bytes);
      });
    }
  }

  private close(): void {
    if (this.closed) return;
    this.closed = true;
    if (this.waitTimer !== null) clearTimeout(this.waitTimer);
    this.args.pool.forget(this.resume);
    this.endHold();
    this.args.client.destroy();
    this.args.upstream.destroy();
  }
}

export async function startDatabaseLink(
  options: DatabaseLinkOptions,
  now: () => number = () => performance.now()
): Promise<DatabaseLink> {
  const upstreamUrl = new URL(options.upstreamUrl);
  const upstreamPort = Number(upstreamUrl.port || 5432);
  const pool = createSessionPool(options.sessions);
  const connections: LinkConnection[] = [];
  const sockets = new Set<net.Socket>();
  const server = net.createServer({ noDelay: true }, (client) => {
    const upstream = net.connect({
      port: upstreamPort,
      host: upstreamUrl.hostname,
      noDelay: true,
    });
    for (const socket of [client, upstream]) {
      sockets.add(socket);
      socket.once('close', () => sockets.delete(socket));
    }
    connections.push(
      new LinkConnection({
        id: connections.length,
        client,
        upstream,
        pool,
        options,
        now,
      })
    );
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port ?? 0, '127.0.0.1', () => resolve());
  });
  const address = server.address();
  if (address === null || typeof address === 'string')
    throw new Error('the database link did not bind a TCP port');
  const port = address.port;
  const url = new URL(options.upstreamUrl);
  url.hostname = '127.0.0.1';
  url.port = String(port);
  return {
    url: url.toString(),
    port,
    summary() {
      const bills = connections.map((connection) => connection.bill());
      return {
        connections: bills.length,
        peakSessions: pool.peak(),
        refused: bills.filter((bill) => bill.refused).length,
        bills,
      };
    },
    stop: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        for (const socket of sockets) socket.destroy();
      }),
  };
}
