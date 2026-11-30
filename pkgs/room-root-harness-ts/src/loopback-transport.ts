import type { RoomServer } from '@pkgs/room-root-server-ts/room-server';
import type {
  ClientTransport,
  ClientTransportHandlers,
} from '@pkgs/room-root-shared-ts/transport';
import type {
  RoomCommandPayload,
  RoomEvent,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';
import { ROOM_WIRE_KIND } from '@pkgs/room-root-shared-ts/wire';
import type { RoomEdgeFaultController } from './edge-faults';
import type { HarnessRoomNetwork } from './network';
import type { SerialQueue } from './serial-queue';

export type HarnessLoopbackRoomTransportArgs<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
> = {
  readonly getServer: () => RoomServer<S, C, E, string>;
  readonly connectionId: string;
  readonly identity: string;
  readonly clientKey: string;
  readonly network: HarnessRoomNetwork;
  readonly serverQueue: SerialQueue;
  readonly boundary?: RoomEdgeFaultController;
  readonly onBoundaryCrash?: (clientKey: string) => void;
};

function wireKind(payload: unknown): string | null {
  if (typeof payload !== 'object' || payload === null) return null;
  if (!('kind' in payload)) return null;
  const kind = (payload as { kind: unknown }).kind;
  return typeof kind === 'string' ? kind : null;
}

export class HarnessLoopbackRoomTransport<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
> implements ClientTransport
{
  private readonly handlers = new Set<(raw: unknown) => void>();
  private readonly handlerSets: ClientTransportHandlers[] = [];
  private sendChain: Promise<void> = Promise.resolve();
  opened = false;
  private linkUp = true;
  private connectionId: string;
  private readonly getServer: () => RoomServer<S, C, E, string>;
  private readonly identity: string;
  private readonly clientKey: string;
  private readonly network: HarnessRoomNetwork;
  private readonly serverQueue: SerialQueue;
  private readonly boundary: RoomEdgeFaultController | undefined;
  private readonly onBoundaryCrash: ((clientKey: string) => void) | undefined;

  constructor(args: HarnessLoopbackRoomTransportArgs<S, C, E>) {
    this.getServer = args.getServer;
    this.connectionId = args.connectionId;
    this.identity = args.identity;
    this.clientKey = args.clientKey;
    this.network = args.network;
    this.serverQueue = args.serverQueue;
    this.boundary = args.boundary;
    this.onBoundaryCrash = args.onBoundaryCrash;
  }

  setConnectionId(connectionId: string): void {
    this.connectionId = connectionId;
  }

  get isConnected(): boolean {
    return this.opened && this.linkUp;
  }

  flushSendChain(): Promise<void> {
    return this.sendChain.then(() => undefined);
  }

  async connect(): Promise<void> {
    this.opened = true;
    this.linkUp = true;
    for (const h of this.handlerSets) {
      h.onOpen?.();
    }
  }

  softDisconnect(): void {
    if (!this.linkUp && !this.opened) return;
    this.linkUp = false;
    this.opened = false;
    for (const h of this.handlerSets) {
      h.onClose?.();
    }
  }

  softReconnect(): void {
    this.opened = true;
    this.linkUp = true;
    for (const h of this.handlerSets) {
      h.onOpen?.();
    }
  }

  sendJson(payload: unknown): void {
    if (!this.linkUp) return;
    const connectionId = this.connectionId;
    const identity = this.identity;
    this.network.sendToServer(this.clientKey, {
      connectionId,
      identity,
      payload,
    });
  }

  injectToServer(payload: unknown, opts?: { readonly direct?: boolean }): void {
    if (opts?.direct === true) {
      this.sendChain = this.sendChain
        .catch(() => undefined)
        .then(() =>
          this.serverQueue.enqueue(() =>
            this.getServer().handleClientMessage(
              this.connectionId,
              this.identity,
              payload
            )
          )
        );
      return;
    }
    this.sendJson(payload);
  }

  enqueueFromServer(payload: unknown): void {
    if (!this.linkUp) return;
    this.network.sendToClient(this.clientKey, payload);
  }

  injectFromServer(payload: unknown): void {
    this.deliverToClientNow(payload);
  }

  deliverToClientNow(payload: unknown): void {
    this.maybeTripBoundary(payload);
    for (const h of [...this.handlers]) {
      h(payload);
    }
  }

  private maybeTripBoundary(payload: unknown): void {
    if (this.boundary === undefined) return;
    const kind = wireKind(payload);
    if (kind === ROOM_WIRE_KIND.welcome) {
      if (this.boundary.takeCrash(this.clientKey, 'afterNextWelcome')) {
        this.onBoundaryCrash?.(this.clientKey);
      }
    }
    if (kind === ROOM_WIRE_KIND.committed) {
      if (this.boundary.takeCrash(this.clientKey, 'afterNextCommitted')) {
        this.onBoundaryCrash?.(this.clientKey);
      }
      if (this.boundary.takeCrash(this.clientKey, 'afterNextCommandAck')) {
        this.onBoundaryCrash?.(this.clientKey);
      }
    }
    if (kind === ROOM_WIRE_KIND.rejected) {
      if (this.boundary.takeCrash(this.clientKey, 'afterNextCommandAck')) {
        this.onBoundaryCrash?.(this.clientKey);
      }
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

  destroy(): void {
    this.handlers.clear();
    this.handlerSets.length = 0;
    this.opened = false;
    this.linkUp = false;
  }
}
