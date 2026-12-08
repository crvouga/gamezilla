import { exceedsClientFrameLimit } from '@pkgs/room-root-shared-ts/bounds';
import { isReservedRoomIdentity } from '@pkgs/room-root-shared-ts/service-identity';
import type {
  ClientTransport,
  ClientTransportHandlers,
} from '@pkgs/room-root-shared-ts/transport';
import type { RoomActor } from '@pkgs/room-root-shared-ts/types';
export type LoopbackRoomHost = {
  registerConnection(
    id: string,
    send: (payload: unknown) => void,
    actor: RoomActor,
    options?: { readonly silent?: boolean; readonly grants?: readonly string[] }
  ): void;
  unregisterConnection(id: string): void;
  handleClientMessage(
    connectionId: string,
    identity: string,
    raw: unknown
  ): Promise<void>;
};

export type LoopbackRoomTransportArgs = {
  readonly server: LoopbackRoomHost;
  readonly connectionId: string;
  readonly identity: string;
  readonly clientId: string;
  readonly grants?: readonly string[];
};

const FLUSH_ROUND_LIMIT = 1000;

export class LoopbackRoomTransport implements ClientTransport {
  private readonly handlers = new Set<(raw: unknown) => void>();
  private readonly handlerSets: ClientTransportHandlers[] = [];
  private sendChain: Promise<void> = Promise.resolve();
  private registered = false;
  opened = false;

  private readonly server: LoopbackRoomHost;
  private readonly connectionId: string;
  private readonly identity: string;
  private readonly clientId: string;
  private readonly grants: readonly string[];

  constructor(args: LoopbackRoomTransportArgs) {
    this.server = args.server;
    this.connectionId = args.connectionId;
    this.identity = args.identity;
    this.clientId = args.clientId;
    this.grants = args.grants ?? [];
  }

  get isConnected(): boolean {
    return this.opened;
  }

  async connect(): Promise<void> {
    if (isReservedRoomIdentity(this.identity)) {
      throw new Error('identity is reserved for the room itself');
    }
    if (!this.registered) {
      this.server.registerConnection(
        this.connectionId,
        (msg) => {
          this.deliverToClient(msg);
        },
        { id: this.identity, clientId: this.clientId },
        { grants: this.grants }
      );
      this.registered = true;
    }
    this.opened = true;
    for (const h of this.handlerSets) {
      h.onOpen?.();
    }
  }

  sendJson(payload: unknown): void {
    const raw = JSON.stringify(payload);
    if (typeof raw !== 'string') return;
    if (exceedsClientFrameLimit(raw)) {
      this.closeFromServer();
      return;
    }
    const wire: unknown = JSON.parse(raw);
    this.sendChain = this.sendChain
      .catch(() => undefined)
      .then(() =>
        this.server.handleClientMessage(this.connectionId, this.identity, wire)
      )
      .catch((err: unknown) => {
        for (const h of this.handlerSets) {
          h.onError?.(err instanceof Error ? err : new Error(String(err)));
        }
      });
  }

  async flush(): Promise<void> {
    for (let round = 0; round < FLUSH_ROUND_LIMIT; round++) {
      const chain = this.sendChain;
      await chain;
      if (chain === this.sendChain) return;
    }
    throw new RangeError(
      `flush did not settle within ${FLUSH_ROUND_LIMIT} send rounds`
    );
  }

  deliverToClient(payload: unknown): void {
    const raw = JSON.stringify(payload);
    const wire: unknown = typeof raw === 'string' ? JSON.parse(raw) : payload;
    for (const h of this.handlers) {
      h(wire);
    }
  }

  subscribe(handler: (raw: unknown) => void): () => void {
    this.handlers.add(handler);
    return () => {
      this.handlers.delete(handler);
    };
  }

  onHandlers(h: ClientTransportHandlers): () => void {
    this.handlerSets.push(h);
    return () => {
      const i = this.handlerSets.indexOf(h);
      if (i >= 0) this.handlerSets.splice(i, 1);
    };
  }

  closeFromServer(): void {
    if (!this.registered) return;
    this.registered = false;
    this.opened = false;
    this.server.unregisterConnection(this.connectionId);
    for (const h of [...this.handlerSets]) h.onClose?.();
  }

  destroy(): void {
    if (this.registered) {
      this.server.unregisterConnection(this.connectionId);
      this.registered = false;
    }
    this.handlers.clear();
    this.handlerSets.length = 0;
    this.opened = false;
  }
}
