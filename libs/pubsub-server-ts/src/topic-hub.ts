import {
  encodePayload,
  PAYLOAD_MAX_BYTES,
} from '@pkgs/pubsub-root-shared-ts/payload';

export type TopicSocket = {
  readonly send: (message: string) => void;
  readonly close: (code: number, reason: string) => void;
  readonly deserializeAttachment: () => unknown;
};

export type TopicSession = {
  readonly expiresAt: number;
  readonly canPublish: boolean;
};

function session(socket: TopicSocket): TopicSession | null {
  const value = socket.deserializeAttachment();
  if (typeof value !== 'object' || value === null) return null;
  if (!('expiresAt' in value) || typeof value.expiresAt !== 'number')
    return null;
  if (!('canPublish' in value) || typeof value.canPublish !== 'boolean')
    return null;
  return { expiresAt: value.expiresAt, canPublish: value.canPublish };
}

/** Sockets are owned by the Durable Object, so hibernation loses no subscriptions. */
export class TopicHub {
  constructor(
    private readonly sockets: () => readonly TopicSocket[],
    private readonly now: () => number
  ) {}

  private active(socket: TopicSocket): TopicSession | null {
    const access = session(socket);
    if (access !== null && access.expiresAt > this.now()) return access;
    socket.close(1008, 'Realtime authorization expired');
    return null;
  }

  publish(data: unknown): void {
    const payload = encodePayload(data);
    for (const socket of this.sockets()) {
      if (this.active(socket) === null) continue;
      try {
        socket.send(payload);
      } catch {
        socket.close(1011, 'Reconnect to resume realtime');
      }
    }
  }

  receive(socket: TopicSocket, message: string | ArrayBuffer): void {
    const access = this.active(socket);
    if (access === null) return;
    if (!access.canPublish) {
      socket.close(1008, 'This session cannot publish to this topic');
      return;
    }
    if (
      typeof message !== 'string' ||
      new TextEncoder().encode(message).byteLength > PAYLOAD_MAX_BYTES
    ) {
      socket.close(1009, 'Realtime message exceeds the limit');
      return;
    }
    try {
      this.publish(JSON.parse(message));
    } catch {
      socket.close(1007, 'Realtime messages must contain JSON');
    }
  }

  /** Close expired credentials even when the topic is idle. */
  nextExpiry(): number | null {
    let next: number | null = null;
    for (const socket of this.sockets()) {
      const access = this.active(socket);
      if (access !== null)
        next = Math.min(next ?? access.expiresAt, access.expiresAt);
    }
    return next;
  }
}
