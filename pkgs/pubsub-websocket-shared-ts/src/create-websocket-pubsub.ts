import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { Logger } from '@pkgs/logger-shared-ts/logger';
import type {
  PubSub,
  PubSubStatus,
} from '@pkgs/pubsub-root-shared-ts/interface';
import {
  decodePayload,
  encodePayload,
} from '@pkgs/pubsub-root-shared-ts/payload';
import { PubSubClosedError } from '@pkgs/pubsub-root-shared-ts/pubsub-closed-error';
import { PubSubPublishError } from '@pkgs/pubsub-root-shared-ts/pubsub-publish-error';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import { assertValidTopic } from '@pkgs/pubsub-root-shared-ts/topic';
import { fullJitterDelayMs } from './reconnect-backoff';
import type { OpenSocket, SocketConnection } from './socket';
import { TopicGrants } from './topic-grants';
import {
  type ClientFrame,
  encodeFrame,
  type HubFrame,
  KEEPALIVE_PING,
  KEEPALIVE_PONG,
  parseHubFrame,
} from './wire';

type Handler = (data: unknown) => void;

/**
 * Query parameters that identify the connecting person, asked for before
 * every connection. `fresh` is set when the last attempt ended before the
 * hub admitted it, so a credential that may have expired is renewed.
 */
export type WebSocketPubSubCredentials = (
  fresh: boolean
) => Promise<Readonly<Record<string, string>>>;

export type WebSocketPubSubOptions = {
  /** The hub's WebSocket address (`ws:` / `wss:`). */
  readonly url: string;
  readonly credentials: WebSocketPubSubCredentials;
  readonly openSocket: OpenSocket;
  readonly timers: Timers;
  /** Reconnect jitter. */
  readonly random: () => number;
  readonly logger: Logger;
  readonly reconnect?: { readonly baseMs?: number; readonly maxMs?: number };
  /** How often an idle connection proves it is still there. */
  readonly keepaliveMs?: number;
};

/** Full-duplex pub/sub over one WebSocket to a fan-out hub. */
export function createWebSocketPubSub(options: WebSocketPubSubOptions): PubSub {
  return new WebSocketPubSub(options);
}

type Live = {
  readonly socket: SocketConnection;
  /** Topics wanted when the credentials were asked for. */
  readonly wantedAtConnect: readonly Topic[];
  admitted: boolean;
  /** A keepalive went out and nothing has come back since. */
  awaitingPong: boolean;
};

class WebSocketPubSub implements PubSub {
  private readonly baseMs: number;
  private readonly maxMs: number;
  private readonly keepaliveMs: number;
  private live: Live | null = null;
  private currentStatus: PubSubStatus = 'connecting';
  private closed = false;
  private renewCredentials = false;
  private reconnectAttempt = 0;
  private reconnectTimer: unknown | null = null;
  private keepaliveTimer: unknown | null = null;
  private readonly topics = new Map<Topic, Set<Handler>>();
  private readonly pending = new Set<Topic>();
  private readonly grants = new TopicGrants();
  private readonly statusListeners = new Set<(s: PubSubStatus) => void>();
  private readonly connectWaiters = new Set<() => void>();

  constructor(private readonly options: WebSocketPubSubOptions) {
    this.baseMs = options.reconnect?.baseMs ?? 500;
    this.maxMs = options.reconnect?.maxMs ?? 30_000;
    this.keepaliveMs = options.keepaliveMs ?? 25_000;
    void this.openConnection();
  }

  async publish(topic: Topic, data: unknown): Promise<void> {
    this.assertOpen();
    assertValidTopic(topic);
    const payload = encodePayload(data);
    await this.waitUntilConnected();
    // A topic the grants do not name is never sent: the hub would drop it.
    if (!this.grants.isGranted(topic)) {
      throw new PubSubPublishError(
        `Publish error: ${topic} is not granted to this connection`
      );
    }
    const live = this.live;
    if (live === null || !live.admitted) {
      throw new PubSubPublishError('PubSub WebSocket is not connected');
    }
    live.socket.send(encodeFrame({ op: 'pub', topic, data: payload }));
  }

  subscribe(topic: Topic, handler: Handler): () => void {
    this.assertOpen();
    assertValidTopic(topic);
    let set = this.topics.get(topic);
    const isFirst = !set;
    if (!set) {
      set = new Set();
      this.topics.set(topic, set);
    }
    set.add(handler);
    if (isFirst && this.live?.admitted) this.subscribeWanted(topic);
    return () => this.unsubscribeHandler(topic, handler);
  }

  status(): PubSubStatus {
    return this.closed ? 'down' : this.currentStatus;
  }

  onStatus(cb: (s: PubSubStatus) => void): () => void {
    if (this.closed) return () => undefined;
    this.statusListeners.add(cb);
    return () => {
      this.statusListeners.delete(cb);
    };
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.clearTimer('reconnectTimer');
    this.clearTimer('keepaliveTimer');
    this.topics.clear();
    this.pending.clear();
    this.statusListeners.clear();
    this.currentStatus = 'down';
    const live = this.live;
    this.live = null;
    live?.socket.close();
    this.flushConnectWaiters();
  }

  private unsubscribeHandler(topic: Topic, handler: Handler): void {
    const set = this.topics.get(topic);
    if (!set) return;
    set.delete(handler);
    if (set.size > 0) return;
    this.topics.delete(topic);
    this.pending.delete(topic);
    this.grants.forget(topic);
    if (this.live?.admitted) {
      this.send({ op: 'unsub', topic });
      this.markReadyIfSettled();
    }
  }

  private async openConnection(): Promise<void> {
    if (this.closed) return;
    this.setStatus('connecting');
    const wantedAtConnect = [...this.topics.keys()];
    try {
      const query = await this.options.credentials(this.renewCredentials);
      if (this.closed) return;
      const url = new URL(this.options.url);
      for (const [name, value] of Object.entries(query)) {
        url.searchParams.set(name, value);
      }
      this.connect(url.toString(), wantedAtConnect);
    } catch (error) {
      this.options.logger.warn('connect failed', { error: String(error) });
      this.connectionLost(null);
    }
  }

  private connect(url: string, wantedAtConnect: readonly Topic[]): void {
    let live: Live | null = null;
    const socket = this.options.openSocket(url, {
      onOpen: () => {
        if (live !== null && this.live === live) this.startKeepalive(live);
      },
      onMessage: (raw) => {
        if (live !== null && this.live === live) this.receive(live, raw);
      },
      onClose: () => {
        if (live !== null && this.live === live) this.connectionLost(live);
      },
    });
    live = {
      socket,
      wantedAtConnect,
      admitted: false,
      awaitingPong: false,
    };
    this.live = live;
  }

  private receive(live: Live, raw: string): void {
    live.awaitingPong = false;
    if (raw === KEEPALIVE_PONG) return;
    const frame = parseHubFrame(raw);
    if (frame === null) {
      this.options.logger.warn('malformed hub frame dropped');
      return;
    }
    this.onFrame(live, frame);
  }

  private onFrame(live: Live, frame: HubFrame): void {
    if (frame.op === 'grants') {
      live.admitted = true;
      this.renewCredentials = false;
      this.grants.afterAuthorization(
        frame.topics ?? undefined,
        live.wantedAtConnect
      );
      this.pending.clear();
      this.subscribeGranted();
      return;
    }
    if (frame.op === 'suback') {
      this.pending.delete(frame.topic);
      this.markReadyIfSettled();
      return;
    }
    if (frame.op === 'refused') {
      // Every refusal of one batch ends in the same reconnect: say so once.
      if (this.reconnectTimer === null) {
        this.options.logger.warn('subscription refused; reconnecting', {
          topic: frame.topic,
        });
      }
      this.scheduleReconnect();
      return;
    }
    this.dispatch(frame.topic, frame.data);
  }

  /**
   * Once admitted: every wanted topic the grants name. A topic they were
   * asked about and refused is left out; one wanted since asks for a fresh
   * connection.
   */
  private subscribeGranted(): void {
    const wanted = [...this.topics.keys()];
    const withheld = this.grants.withheld(wanted);
    if (withheld.length > 0) {
      this.options.logger.debug('topics not granted; left out', {
        topics: withheld,
      });
    }
    this.subscribeTopics(this.grants.subscribable(wanted));
    if (this.grants.unasked(wanted).length > 0) this.scheduleReconnect();
  }

  private subscribeWanted(topic: Topic): void {
    const decision = this.grants.decide(topic);
    if (decision === 'subscribe') {
      this.subscribeTopics([topic]);
    } else if (decision === 'reauthorize') {
      this.scheduleReconnect();
    } else {
      this.options.logger.debug('topics not granted; left out', {
        topics: [topic],
      });
    }
  }

  private subscribeTopics(topics: readonly Topic[]): void {
    for (const topic of topics) this.pending.add(topic);
    if (topics.length > 0) this.setStatus('connecting');
    for (const topic of topics) this.send({ op: 'sub', topic });
    this.markReadyIfSettled();
  }

  /** Connected only once the hub confirmed every wanted subscription. */
  private markReadyIfSettled(): void {
    if (
      this.closed ||
      !this.live?.admitted ||
      this.pending.size > 0 ||
      this.reconnectTimer !== null
    )
      return;
    this.reconnectAttempt = 0;
    this.setStatus('connected');
    this.flushConnectWaiters();
  }

  private dispatch(topic: Topic, raw: string): void {
    const set = this.topics.get(topic);
    if (!set) return;
    const data = decodePayload(raw, this.options.logger);
    if (data === undefined) return;
    for (const handler of [...set]) {
      try {
        handler(data);
      } catch (error) {
        this.options.logger.warn('handler error contained', {
          error: String(error),
        });
      }
    }
  }

  private send(frame: ClientFrame): void {
    this.live?.socket.send(encodeFrame(frame));
  }

  private startKeepalive(live: Live): void {
    this.clearTimer('keepaliveTimer');
    this.keepaliveTimer = this.options.timers.setInterval(() => {
      if (this.live !== live) return;
      if (live.awaitingPong) {
        // Nothing came back for a whole interval: the path is gone.
        live.socket.close();
        this.connectionLost(live);
        return;
      }
      live.awaitingPong = true;
      live.socket.send(KEEPALIVE_PING);
    }, this.keepaliveMs);
  }

  private connectionLost(live: Live | null): void {
    if (this.closed) return;
    if (live !== null && !live.admitted) this.renewCredentials = true;
    this.clearTimer('keepaliveTimer');
    this.setStatus('down');
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    if (this.closed || this.reconnectTimer !== null) return;
    const delay = fullJitterDelayMs(
      this.reconnectAttempt,
      this.baseMs,
      this.maxMs,
      this.options.random
    );
    this.reconnectAttempt += 1;
    if (this.currentStatus === 'connected') this.setStatus('connecting');
    this.reconnectTimer = this.options.timers.setTimeout(() => {
      this.reconnectTimer = null;
      const old = this.live;
      this.live = null;
      this.clearTimer('keepaliveTimer');
      old?.socket.close();
      void this.openConnection();
    }, delay);
  }

  private clearTimer(name: 'reconnectTimer' | 'keepaliveTimer'): void {
    const timer = this[name];
    if (timer === null) return;
    if (name === 'reconnectTimer') this.options.timers.clearTimeout(timer);
    else this.options.timers.clearInterval(timer);
    this[name] = null;
  }

  private setStatus(next: PubSubStatus): void {
    if (this.currentStatus === next) return;
    this.currentStatus = next;
    for (const cb of [...this.statusListeners]) {
      try {
        cb(next);
      } catch (error) {
        this.options.logger.warn('onStatus error contained', {
          error: String(error),
        });
      }
    }
  }

  private waitUntilConnected(): Promise<void> {
    if (this.closed) return Promise.reject(new PubSubClosedError());
    if (this.live?.admitted && this.currentStatus === 'connected')
      return Promise.resolve();
    return new Promise((resolve, reject) => {
      const finish = () => {
        this.connectWaiters.delete(finish);
        if (this.closed) reject(new PubSubClosedError());
        else resolve();
      };
      this.connectWaiters.add(finish);
    });
  }

  private flushConnectWaiters(): void {
    for (const waiter of [...this.connectWaiters]) waiter();
    this.connectWaiters.clear();
  }

  private assertOpen(): void {
    if (this.closed) throw new PubSubClosedError();
  }
}
