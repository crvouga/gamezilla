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

type LinkState = {
  inner: ClientTransport | null;
  wanted: boolean;
  destroyed: boolean;
};

type Link = {
  readonly attach: () => ClientTransport;
  readonly drop: () => void;
  readonly discardFailed: (next: ClientTransport) => void;
  readonly tick: () => void;
};

function createLink(
  args: PartitionAwareRoomArgs,
  state: LinkState,
  relay: ClientTransportHandlers,
  frameHandlers: ReadonlySet<(raw: unknown) => void>
): Link {
  const drop = (): void => {
    if (state.inner === null) return;
    const dead = state.inner;
    state.inner = null;
    dead.destroy();
    relay.onClose?.();
  };

  const attach = (): ClientTransport => {
    const next = args.open();
    next.subscribe((raw) => {
      for (const h of [...frameHandlers]) h(raw);
    });
    next.onHandlers({
      ...relay,
      onClose: () => {
        if (state.inner === next) drop();
      },
    });
    state.inner = next;
    return next;
  };

  const discardFailed = (next: ClientTransport): void => {
    if (state.inner !== next) return;
    state.inner = null;
    next.destroy();
  };

  const tick = (): void => {
    if (state.destroyed || !state.wanted) return;
    if (!args.reachable()) {
      drop();
      return;
    }
    if (state.inner !== null) return;
    const next = attach();
    Promise.resolve(next.connect()).catch(() => {
      discardFailed(next);
    });
  };

  return { attach, drop, discardFailed, tick };
}

export function partitionAwareRoomTransport(
  args: PartitionAwareRoomArgs
): ClientTransport {
  const { frameHandlers, handlerSets, subscribe, onHandlers } =
    transportListeners();
  const state: LinkState = { inner: null, wanted: false, destroyed: false };
  let stopHeartbeat: (() => void) | null = null;
  const relay = transportRelay(handlerSets);
  const link = createLink(args, state, relay, frameHandlers);

  return {
    get isConnected() {
      return state.inner?.isConnected ?? false;
    },
    async connect() {
      state.wanted = true;
      stopHeartbeat ??= startRoomHeartbeat(args, link.tick);
      if (!args.reachable()) {
        throw new Error('harness room: server unreachable');
      }
      const next = state.inner ?? link.attach();
      await connectOrDiscard(next, link.discardFailed);
    },
    sendJson(payload) {
      if (!args.reachable()) {
        link.drop();
        return;
      }
      if (state.inner === null) return;
      state.inner.sendJson(payload);
    },
    subscribe,
    onHandlers,
    reconnect() {
      link.drop();
      link.tick();
    },
    destroy() {
      state.destroyed = true;
      state.wanted = false;
      stopHeartbeat?.();
      stopHeartbeat = null;
      state.inner?.destroy();
      state.inner = null;
      frameHandlers.clear();
      handlerSets.length = 0;
    },
  };
}
