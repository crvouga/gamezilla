import type { Topic } from './topic';

export type PubSubStatus = 'connected' | 'connecting' | 'down';

export interface PubSub {
  publish(topic: Topic, data: unknown): Promise<void>;
  subscribe(topic: Topic, handler: (data: unknown) => void): () => void;
  status(): PubSubStatus;
  onStatus(cb: (s: PubSubStatus) => void): () => void;
  close(): void;
}
