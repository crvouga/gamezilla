import type { PubSub, PubSubStatus } from './interface';
import { encodePayload } from './payload';
import { PubSubClosedError } from './pubsub-closed-error';
import type { Topic } from './topic';
import { assertValidTopic } from './topic';
import { WebSocketChannel } from './websocket-channel';
import type { WebSocketPubSubOptions } from './websocket-options';

type Handler = (data: unknown) => void;
type Channel = {
  readonly connection: WebSocketChannel;
  readonly handlers: Set<Handler>;
};

export function createWebSocketPubSub(options: WebSocketPubSubOptions): PubSub {
  const channels = new Map<Topic, Channel>();
  const listeners = new Set<(status: PubSubStatus) => void>();
  let closed = false;
  let status: PubSubStatus = 'connected';

  const checkOpen = () => {
    if (closed) throw new PubSubClosedError();
  };
  const changed = () => {
    if (closed) return;
    const next = [...channels.values()].every((c) => c.connection.ready())
      ? 'connected'
      : 'connecting';
    if (next === status) return;
    status = next;
    for (const listener of listeners) listener(status);
  };
  const channelFor = (topic: Topic): Channel => {
    checkOpen();
    assertValidTopic(topic);
    const existing = channels.get(topic);
    if (existing !== undefined) return existing;
    const handlers = new Set<Handler>();
    const connection = new WebSocketChannel(
      topic,
      options,
      (data) => {
        for (const handler of handlers) {
          try {
            handler(data);
          } catch {
            options.logger.warn('pubsub handler failed');
          }
        }
      },
      changed
    );
    const channel = { handlers, connection };
    channels.set(topic, channel);
    changed();
    void connection.open().catch(() => undefined);
    return channel;
  };

  return {
    async publish(topic, data) {
      checkOpen();
      const payload = encodePayload(data);
      await channelFor(topic).connection.publish(payload);
    },
    subscribe(topic, handler) {
      const channel = channelFor(topic);
      channel.handlers.add(handler);
      return () => {
        channel.handlers.delete(handler);
        if (channel.handlers.size > 0) return;
        channel.connection.close();
        if (channels.get(topic) === channel) channels.delete(topic);
        changed();
      };
    },
    status: () => (closed ? 'down' : status),
    onStatus(listener) {
      if (closed) return () => undefined;
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    close() {
      if (closed) return;
      closed = true;
      listeners.clear();
      for (const channel of channels.values()) channel.connection.close();
      channels.clear();
    },
  };
}
