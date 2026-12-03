import type { Timers } from '@pkgs/clock-shared-ts/types';
import type {
  ClientTransport,
  ClientTransportHandlers,
} from '@pkgs/room-root-shared-ts/transport';

export const ROOM_HEARTBEAT_MS = 1_000;

async function connectOrDiscard(
  transport: ClientTransport,
  discard: (transport: ClientTransport) => void
): Promise<void> {
  try {
    await Promise.resolve(transport.connect());
  } catch (cause) {
    discard(transport);
    throw cause;
  }
}

function transportRelay(
  handlers: readonly ClientTransportHandlers[]
): ClientTransportHandlers {
  return {
    onOpen: () => {
      for (const h of [...handlers]) h.onOpen?.();
    },
    onClose: () => {
      for (const h of [...handlers]) h.onClose?.();
    },
    onError: (err) => {
      for (const h of [...handlers]) h.onError?.(err);
    },
  };
}

function startRoomHeartbeat(
  args: {
    readonly timers: Timers;
    readonly subscribeReachability?: (listener: () => void) => () => void;
  },
  tick: () => void
): () => void {
  const handle = args.timers.setInterval(tick, ROOM_HEARTBEAT_MS);
  const unsubscribe = args.subscribeReachability?.(tick);
  return () => {
    args.timers.clearInterval(handle);
    unsubscribe?.();
  };
}

function transportListeners() {
  const frameHandlers = new Set<(raw: unknown) => void>();
  const handlerSets: ClientTransportHandlers[] = [];
  const subscribe: ClientTransport['subscribe'] = (handler) => {
    frameHandlers.add(handler);
    return () => {
      frameHandlers.delete(handler);
    };
  };
  const onHandlers: ClientTransport['onHandlers'] = (h) => {
    handlerSets.push(h);
    return () => {
      const i = handlerSets.indexOf(h);
      if (i >= 0) handlerSets.splice(i, 1);
    };
  };
  return { frameHandlers, handlerSets, subscribe, onHandlers };
}

type PartitionAwareRoomArgs = {
  readonly open: () => ClientTransport;
  readonly reachable: () => boolean;
  readonly timers: Timers;
  readonly subscribeReachability?: (listener: () => void) => () => void;
};

export function partitionAwareRoomTransport(
  args: PartitionAwareRoomArgs
): ClientTransport {
  const { frameHandlers, handlerSets, subscribe, onHandlers } =
    transportListeners();
  let inner: ClientTransport | null = null;
  let wanted = false;
  let destroyed = false;
  let stopHeartbeat: (() => void) | null = null;

  const relay = transportRelay(handlerSets);

  const attach = (): ClientTransport => {
    const next = args.open();
    next.subscribe((raw) => {
      for (const h of [...frameHandlers]) h(raw);
    });
    next.onHandlers({
      ...relay,
      onClose: () => {
        if (inner === next) drop();
      },
    });
    inner = next;
    return next;
  };

  const drop = (): void => {
    if (inner === null) return;
    const dead = inner;
    inner = null;
    dead.destroy();
    relay.onClose?.();
  };

  const discardFailed = (next: ClientTransport): void => {
    if (inner !== next) return;
    inner = null;
    next.destroy();
  };

  const tick = (): void => {
    if (destroyed || !wanted) return;
    if (!args.reachable()) {
      drop();
      return;
    }
    if (inner !== null) return;
    const next = attach();
    Promise.resolve(next.connect()).catch(() => {
      discardFailed(next);
    });
  };

  return {
    get isConnected() {
      return inner?.isConnected ?? false;
    },
    async connect() {
      wanted = true;
      stopHeartbeat ??= startRoomHeartbeat(args, tick);
      if (!args.reachable()) {
        throw new Error('harness room: server unreachable');
      }
      const next = inner ?? attach();
      await connectOrDiscard(next, discardFailed);
    },
    sendJson(payload) {
      if (!args.reachable()) {
        drop();
        return;
      }
      if (inner === null) return;
      inner.sendJson(payload);
    },
    subscribe,
    onHandlers,
    reconnect() {
      drop();
      tick();
    },
    destroy() {
      destroyed = true;
      wanted = false;
      stopHeartbeat?.();
      stopHeartbeat = null;
      inner?.destroy();
      inner = null;
      frameHandlers.clear();
      handlerSets.length = 0;
    },
  };
}
