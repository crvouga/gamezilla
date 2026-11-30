import type { Logger } from '@pkgs/logger-shared-ts/logger';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import {
  encodeFrame,
  type HubFrame,
  parseClientFrame,
} from '@pkgs/pubsub-websocket-shared-ts/wire';

/**
 * Durable key-value storage the hub keeps its connections in, so a
 * hibernated hub wakes with every subscription it had. A Durable Object's
 * `ctx.storage` in production; a map locally.
 */
export type HubStore = {
  get(key: string): Promise<unknown>;
  put(entries: Readonly<Record<string, unknown>>): Promise<void>;
  delete(keys: readonly string[]): Promise<void>;
  /** Every key starting with `prefix`. */
  keys(prefix: string): Promise<readonly string[]>;
};

/** One accepted socket, found again by its connection id. */
export type HubSocket = {
  send(raw: string): void;
  close(code: number, reason: string): void;
};

export type HubDeps = {
  readonly store: HubStore;
  /** The live socket for a connection id; null once it is gone. */
  readonly socket: (connId: string) => HubSocket | null;
  readonly logger: Logger;
};

/** `|` appears in neither topics nor connection ids. */
const connectionKey = (connId: string) => `conn|${connId}`;
const subscriberPrefix = (topic: Topic) => `sub|${topic}|`;
const subscriberKey = (topic: Topic, connId: string) =>
  `${subscriberPrefix(topic)}${connId}`;
const ownedPrefix = (connId: string) => `own|${connId}|`;
const ownedKey = (connId: string, topic: Topic) =>
  `${ownedPrefix(connId)}${topic}`;

type StoredConnection = { readonly grants: readonly Topic[] | null };

function isStoredConnection(value: unknown): value is StoredConnection {
  if (typeof value !== 'object' || value === null) return false;
  const grants = (value as { grants?: unknown }).grants;
  return (
    grants === null ||
    (Array.isArray(grants) && grants.every((t) => typeof t === 'string'))
  );
}

/**
 * Fan-out of best-effort invalidations to WebSocket subscribers.
 *
 * Each connection is admitted with the topics it may hear (decided by the
 * gateway from the stored rows; null for a service connection, which hears
 * everything) and may subscribe to and publish on exactly those. A message
 * goes to every current subscriber of its topic, the publisher included.
 * Nothing is queued or replayed: a missed message is repaired by the
 * subscriber's next read, because Postgres, not the hub, is the record.
 */
export class PubSubHub {
  private tail: Promise<unknown> = Promise.resolve();

  constructor(private readonly deps: HubDeps) {}

  /** A socket was accepted; tell it what it may hear. */
  open(connId: string, grants: readonly Topic[] | null): Promise<void> {
    return this.serially(() => this.admit(connId, grants));
  }

  /** A frame from a connection, handled after every earlier one. */
  message(connId: string, raw: string): Promise<void> {
    return this.serially(() => this.handle(connId, raw));
  }

  /** The socket closed: forget it and everything it subscribed to. */
  close(connId: string): Promise<void> {
    return this.serially(() => this.forget(connId));
  }

  /** Sends `data` (an encoded payload) to every subscriber of `topic`. */
  publish(topic: Topic, data: string): Promise<number> {
    return this.serially(() => this.fanOut(topic, data));
  }

  /**
   * One event at a time, in arrival order, so a subscribe is stored before
   * the publish sent behind it is fanned out — on every host, whatever its
   * storage awaits.
   */
  private serially<T>(work: () => Promise<T>): Promise<T> {
    const run = this.tail.then(work, work);
    this.tail = run.catch(() => undefined);
    return run;
  }

  private async admit(
    connId: string,
    grants: readonly Topic[] | null
  ): Promise<void> {
    const stored: StoredConnection = { grants };
    await this.deps.store.put({ [connectionKey(connId)]: stored });
    this.sendTo(connId, { op: 'grants', topics: grants });
  }

  private async handle(connId: string, raw: string): Promise<void> {
    const frame = parseClientFrame(raw);
    if (frame === null) return;
    const grants = await this.grantsOf(connId);
    if (grants === undefined) {
      this.deps.socket(connId)?.close(1011, 'unknown connection');
      return;
    }
    const granted = grants === null || grants.has(frame.topic);
    if (frame.op === 'unsub') {
      await this.deps.store.delete([
        subscriberKey(frame.topic, connId),
        ownedKey(connId, frame.topic),
      ]);
      return;
    }
    if (frame.op === 'sub') {
      if (!granted) {
        this.sendTo(connId, { op: 'refused', topic: frame.topic });
        return;
      }
      await this.deps.store.put({
        [subscriberKey(frame.topic, connId)]: 1,
        [ownedKey(connId, frame.topic)]: 1,
      });
      this.sendTo(connId, { op: 'suback', topic: frame.topic });
      return;
    }
    // A publish the grants do not name is dropped; the client never sends one.
    if (granted) await this.fanOut(frame.topic, frame.data);
  }

  private async forget(connId: string): Promise<void> {
    const owned = await this.deps.store.keys(ownedPrefix(connId));
    const topics = owned.map((key) => key.slice(ownedPrefix(connId).length));
    await this.deps.store.delete([
      connectionKey(connId),
      ...owned,
      ...topics.map((topic) => subscriberKey(topic, connId)),
    ]);
  }

  private async fanOut(topic: Topic, data: string): Promise<number> {
    const keys = await this.deps.store.keys(subscriberPrefix(topic));
    const raw = encodeFrame({ op: 'msg', topic, data });
    let delivered = 0;
    for (const key of keys) {
      const connId = key.slice(subscriberPrefix(topic).length);
      const socket = this.deps.socket(connId);
      if (socket === null) {
        // Gone without a close event (the hub was evicted mid-close).
        await this.forget(connId);
        continue;
      }
      try {
        socket.send(raw);
        delivered += 1;
      } catch (error) {
        this.deps.logger.warn('hub send failed', { error: String(error) });
      }
    }
    return delivered;
  }

  private async grantsOf(
    connId: string
  ): Promise<ReadonlySet<Topic> | null | undefined> {
    const stored = await this.deps.store.get(connectionKey(connId));
    if (!isStoredConnection(stored)) return undefined;
    return stored.grants === null ? null : new Set(stored.grants);
  }

  private sendTo(connId: string, frame: HubFrame): void {
    try {
      this.deps.socket(connId)?.send(encodeFrame(frame));
    } catch (error) {
      this.deps.logger.warn('hub send failed', { error: String(error) });
    }
  }
}
