import type { Logger } from '@pkgs/logger-shared-ts/logger';
import type { PubSub, PubSubStatus } from './interface';
import { decodePayload, encodePayload } from './payload';
import { PubSubClosedError } from './pubsub-closed-error';
import { PubSubNotSupportedError } from './pubsub-not-supported-error';
import type { Topic } from './topic';
import { assertValidTopic } from './topic';

type Handler = (data: unknown) => void;

export const IN_MEMORY_PUBSUB_MAX_BUFFER = 256;

export type InMemoryBusPublishListener = (
  topic: Topic,
  encoded: string
) => void;

export type InMemoryBus = {
  publish(topic: Topic, encoded: string, source: InMemoryPubSub): void;
  register(instance: InMemoryPubSub): void;
  unregister(instance: InMemoryPubSub): void;
  listInstances(): readonly InMemoryPubSub[];
  onPublish(listener: InMemoryBusPublishListener): () => void;
};

export function createInMemoryBus(): InMemoryBus {
  const instances = new Set<InMemoryPubSub>();
  const publishListeners = new Set<InMemoryBusPublishListener>();
  return {
    register(instance) {
      instances.add(instance);
    },
    unregister(instance) {
      instances.delete(instance);
    },
    publish(topic, encoded, source) {
      for (const instance of instances) {
        instance.receiveEncoded(topic, encoded, source);
      }
      for (const listener of publishListeners) {
        listener(topic, encoded);
      }
    },
    listInstances() {
      return [...instances];
    },
    onPublish(listener) {
      publishListeners.add(listener);
      return () => {
        publishListeners.delete(listener);
      };
    },
  };
}

export type InMemoryPubSubOptions = {
  readonly bus?: InMemoryBus;
  readonly offlineBuffer?: boolean;
  readonly maxBuffer?: number;
  readonly logger: Logger;
};

type BufferedMessage = {
  readonly topic: Topic;
  readonly data: unknown;
};

export class InMemoryPubSub implements PubSub {
  private readonly handlers = new Map<Topic, Set<Handler>>();
  private readonly statusListeners = new Set<(s: PubSubStatus) => void>();
  private closed = false;
  private forcedStatus: PubSubStatus | null = null;
  private readonly bus: InMemoryBus;
  private readonly offlineBuffer: boolean;
  private readonly maxBuffer: number;
  private readonly buffer: BufferedMessage[] = [];
  private readonly logger: Logger;

  constructor(options: InMemoryPubSubOptions) {
    this.logger = options.logger;
    this.bus = options.bus ?? createInMemoryBus();
    this.offlineBuffer = options.offlineBuffer !== false;
    this.maxBuffer = options.maxBuffer ?? IN_MEMORY_PUBSUB_MAX_BUFFER;
    this.bus.register(this);
  }

  async publish(topic: Topic, data: unknown): Promise<void> {
    this.assertOpen();
    assertValidTopic(topic);
    const encoded = encodePayload(data);
    this.bus.publish(topic, encoded, this);
  }

  subscribe(topic: Topic, handler: Handler): () => void {
    this.assertOpen();
    assertValidTopic(topic);
    let set = this.handlers.get(topic);
    if (!set) {
      set = new Set();
      this.handlers.set(topic, set);
    }
    set.add(handler);
    this.flushBufferedTopic(topic, handler);
    return () => {
      const current = this.handlers.get(topic);
      if (!current) return;
      current.delete(handler);
      if (current.size === 0) this.handlers.delete(topic);
    };
  }

  status(): PubSubStatus {
    if (this.closed) return 'down';
    return this.forcedStatus ?? 'connected';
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
    this.handlers.clear();
    this.statusListeners.clear();
    this.buffer.length = 0;
    this.bus.unregister(this);
  }

  deliverRawForTest(topic: Topic, raw: string): void {
    this.assertOpen();
    assertValidTopic(topic);
    this.dispatchDecoded(topic, decodePayload(raw, this.logger));
  }

  setStatusForTest(status: PubSubStatus): void {
    if (this.closed) return;
    const prev = this.status();
    this.forcedStatus = status;
    for (const cb of [...this.statusListeners]) {
      try {
        cb(status);
      } catch (err) {
        this.logger.warn('status listener error contained', {
          error: String(err),
        });
      }
    }
    if (prev === 'down' && status === 'connected') {
      this.flushAllBuffered();
    }
  }

  subscribedTopicsForTest(): readonly Topic[] {
    return [...this.handlers.keys()];
  }

  topicStatsForTest(): readonly {
    readonly topic: Topic;
    readonly subscriberCount: number;
  }[] {
    return [...this.handlers.entries()].map(([topic, set]) => ({
      topic,
      subscriberCount: set.size,
    }));
  }

  bufferedCountForTest(): number {
    return this.buffer.length;
  }

  receiveEncoded(topic: Topic, encoded: string, _source: InMemoryPubSub): void {
    if (this.closed) return;
    const data = decodePayload(encoded, this.logger);
    if (data === undefined) return;
    if (this.offlineBuffer && this.status() === 'down') {
      if (this.handlers.has(topic)) {
        this.enqueue(topic, data);
      }
      return;
    }
    this.dispatchDecoded(topic, data);
  }

  private enqueue(topic: Topic, data: unknown): void {
    this.buffer.push({ topic, data });
    const excess = this.buffer.length - this.maxBuffer;
    if (excess > 0) {
      this.buffer.splice(0, Math.ceil(excess));
    }
  }

  private flushAllBuffered(): void {
    const pending = this.buffer.splice(0, this.buffer.length);
    for (const msg of pending) {
      this.dispatchDecoded(msg.topic, msg.data);
    }
  }

  private flushBufferedTopic(topic: Topic, handler: Handler): void {
    if (!this.offlineBuffer || this.status() === 'down') return;
    const keep: BufferedMessage[] = [];
    for (const msg of this.buffer) {
      if (msg.topic !== topic) {
        keep.push(msg);
        continue;
      }
      try {
        handler(msg.data);
      } catch (err) {
        this.logger.warn('handler error contained', { error: String(err) });
      }
    }
    this.buffer.length = 0;
    this.buffer.push(...keep);
  }

  private dispatchDecoded(topic: Topic, data: unknown): void {
    if (data === undefined) return;
    const set = this.handlers.get(topic);
    if (!set) return;
    for (const handler of [...set]) {
      try {
        handler(data);
      } catch (err) {
        this.logger.warn('handler error contained', { error: String(err) });
      }
    }
  }

  private assertOpen(): void {
    if (this.closed) throw new PubSubClosedError();
  }
}

export function createInMemoryPubSub(options: InMemoryPubSubOptions): PubSub {
  return new InMemoryPubSub(options);
}

export function createInMemoryPublishOnlyPubSub(options: {
  readonly bus: InMemoryBus;
  readonly logger: Logger;
}): PubSub {
  const duplex = new InMemoryPubSub({ ...options, offlineBuffer: false });
  return {
    publish: (topic, data) => duplex.publish(topic, data),
    subscribe: () => {
      throw new PubSubNotSupportedError('in-memory publish-only');
    },
    status: () => 'connected',
    onStatus: () => () => undefined,
    close: () => {
      duplex.close();
    },
  };
}
