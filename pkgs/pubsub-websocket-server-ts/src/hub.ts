import type { Logger } from '@pkgs/logger-shared-ts/logger';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import {
  encodeFrame,
  type HubFrame,
  parseClientFrame,
} from '@pkgs/pubsub-websocket-shared-ts/wire';

export type HubStore = {
  get(key: string): Promise<unknown>;
  put(entries: Readonly<Record<string, unknown>>): Promise<void>;
  delete(keys: readonly string[]): Promise<void>;
  keys(prefix: string): Promise<readonly string[]>;
};

export type HubSocket = {
  send(raw: string): void;
  close(code: number, reason: string): void;
};

export type HubDeps = {
  readonly store: HubStore;
  readonly socket: (connId: string) => HubSocket | null;
  readonly logger: Logger;
};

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
  if (!('grants' in value)) return false;
  const grants = value.grants;
  return (
    grants === null ||
    (Array.isArray(grants) && grants.every((t) => typeof t === 'string'))
  );
}

export class PubSubHub {
  private tail: Promise<unknown> = Promise.resolve();

  constructor(private readonly deps: HubDeps) {}

  open(connId: string, grants: readonly Topic[] | null): Promise<void> {
    return this.serially(() => this.admit(connId, grants));
  }

  message(connId: string, raw: string): Promise<void> {
    return this.serially(() => this.handle(connId, raw));
  }

  close(connId: string): Promise<void> {
    return this.serially(() => this.forget(connId));
  }

  publish(topic: Topic, data: string): Promise<number> {
    return this.serially(() => this.fanOut(topic, data));
  }

  publishBatch(
    messages: readonly { readonly topic: Topic; readonly data: string }[]
  ): Promise<number> {
    return this.serially(() => this.fanOutBatch(messages));
  }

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

  private async fanOutBatch(
    messages: readonly { readonly topic: Topic; readonly data: string }[]
  ): Promise<number> {
    if (messages.length === 0) return 0;
    const keyLists = await Promise.all(
      messages.map((message) =>
        this.deps.store.keys(subscriberPrefix(message.topic))
      )
    );
    let delivered = 0;
    const forgotten = new Set<string>();
    for (const [index, message] of messages.entries()) {
      const keys = keyLists[index] ?? [];
      const raw = encodeFrame({
        op: 'msg',
        topic: message.topic,
        data: message.data,
      });
      const prefixLen = subscriberPrefix(message.topic).length;
      for (const key of keys) {
        const connId = key.slice(prefixLen);
        if (forgotten.has(connId)) continue;
        const socket = this.deps.socket(connId);
        if (socket === null) {
          forgotten.add(connId);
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
    }
    return delivered;
  }

  private async fanOut(topic: Topic, data: string): Promise<number> {
    const keys = await this.deps.store.keys(subscriberPrefix(topic));
    const raw = encodeFrame({ op: 'msg', topic, data });
    let delivered = 0;
    for (const key of keys) {
      const connId = key.slice(subscriberPrefix(topic).length);
      const socket = this.deps.socket(connId);
      if (socket === null) {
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
