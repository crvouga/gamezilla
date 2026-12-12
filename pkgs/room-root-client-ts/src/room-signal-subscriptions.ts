import type { MessageTag } from '@pkgs/message-shared-ts/message';
import type { RoomSignalListener } from '@pkgs/room-root-shared-ts/signals';
import type {
  RoomCommandPayload,
  RoomError,
} from '@pkgs/room-root-shared-ts/types';

type LiveError = { readonly id: string; readonly error: RoomError };
export class RoomSignalSubscriptions {
  private closed = false;
  private readonly errors = new Set<(event: LiveError) => void>();

  channel(send: (message: RoomCommandPayload) => string | null) {
    return {
      send,
      watch: (listener: RoomSignalListener) => this.subscribe(listener),
      on: <P>(tag: MessageTag<P>, listener: (payload: P) => void) =>
        this.subscribe((message) => {
          if (tag.is(message)) listener(message.payload);
        }),
      onError: (listener: (event: LiveError) => void) => {
        if (!this.closed) this.errors.add(listener);
        return () => {
          this.errors.delete(listener);
        };
      },
    };
  }

  reject(id: string, error: RoomError): void {
    for (const listener of [...this.errors])
      if (this.errors.has(listener)) listener({ id, error });
  }

  private snapshot: readonly RoomSignalListener[] | undefined;
  private readonly listeners = new Set<RoomSignalListener>();

  private subscribe(listener: RoomSignalListener): () => void {
    if (!this.closed) this.listeners.add(listener);
    this.snapshot = undefined;
    return () => {
      this.listeners.delete(listener);
      this.snapshot = undefined;
    };
  }

  publish(payload: RoomCommandPayload): void {
    for (const listener of (this.snapshot ??= [...this.listeners]))
      if (this.listeners.has(listener)) listener(payload);
  }

  clear(): void {
    this.closed = true;
    this.errors.clear();
    this.listeners.clear();
    this.snapshot = undefined;
  }
}
