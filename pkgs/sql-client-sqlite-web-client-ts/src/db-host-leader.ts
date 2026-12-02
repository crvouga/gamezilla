// @io-wall-ok network platform
import type { Timers } from '@pkgs/clock-shared-ts/types';
import type {
  OwnerRuntime,
  TransportOwnerRuntimeFactory,
} from '@pkgs/sql-client-sqlite-web-client-ts/owner-runtime';
import {
  isRpcRequest,
  isRpcResponse,
} from '@pkgs/sql-client-sqlite-web-shared-ts/broker-message-guards';
import type {
  BrokerToTabMessage,
  ConnectResult,
  DbChangedNotify,
  PendingRpc,
  RpcOp,
  RpcRequest,
  RpcResponse,
} from '@pkgs/sql-client-sqlite-web-shared-ts/rpc';
import {
  awaitRpcResponse,
  createRpcIdFactory,
  HEARTBEAT_INTERVAL_MS,
  isLeaderLostError,
  leaderLostError,
  settleRpcResponse,
} from '@pkgs/sql-client-sqlite-web-shared-ts/rpc';

export type LeaderTransport = {
  connect: () => Promise<ConnectResult>;
  disconnect: () => Promise<void>;
  leaveOnUnload: () => void;
  request: <O extends RpcOp>(
    op: O,
    payload: RpcRequest<O>['payload'],
    opts?: { timeoutMs?: number }
  ) => Promise<
    RpcResponse<O> extends { ok: true; result: infer R } ? R : never
  >;
  onChanged: (listener: (notify: DbChangedNotify) => void) => () => void;
  isOwner: () => boolean;
  getOwnerRuntime: () => OwnerRuntime | null;
};

type RequestResult<O extends RpcOp> =
  RpcResponse<O> extends { ok: true; result: infer R } ? R : never;

// Owner and wire responses carry their result untyped. The op's result type is
// the caller's `O`, so the value is handed over through a method-syntax
// resolver, whose parameter is bivariant, the same way PendingRpc carries it.
type UntypedResolver = { resolve(value: unknown): void };

class LeaderTransportImpl implements LeaderTransport {
  private generation = 0;
  private pageReleased = false;
  private readonly dbName: string;
  private readonly timers: Timers;
  private readonly tabId: string;
  private readonly createFn: TransportOwnerRuntimeFactory;
  private readonly nextId: () => string;
  private readonly pending = new Map<string, PendingRpc>();
  private readonly changeListeners = new Set<
    (notify: DbChangedNotify) => void
  >();
  private role: 'owner' | 'proxy' | null = null;
  private ownerRuntime: OwnerRuntime | null = null;
  private rpcChannel: BroadcastChannel | null = null;
  private changedChannel: BroadcastChannel | null = null;
  private releaseLock: (() => void) | null = null;
  private heartbeatTimer: unknown | null = null;
  private unsubOwnerChanged: (() => void) | null = null;
  private connected = false;

  constructor(args: {
    readonly dbName: string;
    readonly timers: Timers;
    readonly tabId: string;
    readonly createOwnerRuntime: TransportOwnerRuntimeFactory;
  }) {
    this.dbName = args.dbName;
    this.timers = args.timers;
    this.tabId = args.tabId;
    this.createFn = args.createOwnerRuntime;
    this.nextId = createRpcIdFactory(`lead_${args.tabId}`);
  }

  private async tryAcquireOwnership(
    generation = this.generation
  ): Promise<'owner' | 'proxy'> {
    const locks = navigator.locks;
    if (locks === undefined) return 'owner';
    return new Promise<'owner' | 'proxy'>((resolve) => {
      void locks.request(
        `db-owner:${this.dbName}`,
        { mode: 'exclusive', ifAvailable: true },
        (lock) => {
          if (lock === null || generation !== this.generation) {
            resolve('proxy');
            return;
          }
          resolve('owner');
          return new Promise<void>((release) => {
            this.releaseLock = release;
          });
        }
      );
    });
  }

  private async becomeOwner(): Promise<void> {
    const generation = this.generation;
    this.ownerRuntime = this.createFn({
      dbName: this.dbName,
      timers: this.timers,
    });
    const runtime = this.ownerRuntime;
    await runtime.open();
    if (generation !== this.generation) {
      runtime.release();
      throw new Error('SQLite page released');
    }
    this.unsubOwnerChanged = runtime.onChanged((notify) => {
      this.changedChannel?.postMessage(notify);
      for (const listener of this.changeListeners) listener(notify);
    });
    this.role = 'owner';
  }

  private async teardownOwner(): Promise<void> {
    this.unsubOwnerChanged?.();
    this.unsubOwnerChanged = null;
    if (this.ownerRuntime !== null) {
      await this.ownerRuntime.close();
      this.ownerRuntime = null;
    }
    if (this.releaseLock !== null) {
      this.releaseLock();
      this.releaseLock = null;
    }
    this.role = null;
  }

  private async onRpcMessage(message: BrokerToTabMessage): Promise<void> {
    if (isRpcResponse(message)) {
      settleRpcResponse(this.pending, message, this.timers);
      return;
    }
    if (!isRpcRequest(message)) return;
    const runtime = this.ownerRuntime;
    if (this.role !== 'owner' || runtime === null) return;
    if (message.from === this.tabId || message.dbName !== this.dbName) return;
    const response = await runtime.handleRequest(message);
    this.rpcChannel?.postMessage({ ...response, from: this.tabId });
  }

  private ensureChannels(): void {
    if (this.rpcChannel === null) {
      this.rpcChannel = new BroadcastChannel(`db-rpc:${this.dbName}`);
      this.rpcChannel.onmessage = (event) => {
        void this.onRpcMessage(event.data);
      };
    }
    if (this.changedChannel === null) {
      this.changedChannel = new BroadcastChannel(`db-changed:${this.dbName}`);
      this.changedChannel.onmessage = (event) => {
        for (const listener of this.changeListeners) listener(event.data);
      };
    }
  }

  async connect(): Promise<ConnectResult> {
    if (this.pageReleased) throw new Error('SQLite page released');
    if (this.connected && this.role !== null) return { role: this.role };
    const generation = this.generation;
    this.ensureChannels();
    const acquired = await this.tryAcquireOwnership(generation);
    if (generation !== this.generation) throw new Error('SQLite page released');
    if (acquired === 'owner') await this.becomeOwner();
    else this.role = 'proxy';
    if (generation !== this.generation) throw new Error('SQLite page released');
    this.connected = true;
    this.startHeartbeat();
    return { role: this.role ?? 'proxy' };
  }

  // The heartbeat clock keeps ticking once per interval for as long as the
  // connection lasts; each tick is a no-op.
  private startHeartbeat(): void {
    this.heartbeatTimer = this.timers.setInterval(
      () => undefined,
      HEARTBEAT_INTERVAL_MS
    );
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer === null) return;
    this.timers.clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = null;
  }

  async disconnect(): Promise<void> {
    if (!this.connected) {
      this.cancelConnection();
      return;
    }
    this.connected = false;
    this.stopHeartbeat();
    await this.teardownOwner();
    this.rpcChannel?.close();
    this.rpcChannel = null;
    this.changedChannel?.close();
    this.changedChannel = null;
    for (const [, entry] of this.pending) {
      this.timers.clearTimeout(entry.timerId);
      entry.reject(leaderLostError('Disconnected'));
    }
    this.pending.clear();
  }

  private async requestFromOwner<O extends RpcOp>(
    runtime: OwnerRuntime,
    op: O,
    payload: RpcRequest<O>['payload']
  ): Promise<RequestResult<O>> {
    const response = await runtime.handleRequest({
      id: this.nextId(),
      dbName: this.dbName,
      op,
      payload,
    });
    if (!response.ok) {
      throw Object.assign(new Error(response.error.message), {
        name: response.error.name,
        code: response.error.code,
        stack: response.error.stack,
      });
    }
    return new Promise<RequestResult<O>>((resolve) => {
      const sink: UntypedResolver = { resolve };
      sink.resolve(response.result);
    });
  }

  private async requestOnce<O extends RpcOp>(
    op: O,
    payload: RpcRequest<O>['payload'],
    opts?: { timeoutMs?: number }
  ): Promise<RequestResult<O>> {
    const runtime = this.ownerRuntime;
    if (this.role === 'owner' && runtime !== null) {
      return this.requestFromOwner(runtime, op, payload);
    }
    const id = this.nextId();
    return awaitRpcResponse<RequestResult<O>>({
      id,
      op,
      pending: this.pending,
      timers: this.timers,
      ...(opts?.timeoutMs !== undefined ? { timeoutMs: opts.timeoutMs } : {}),
      send: () => {
        this.rpcChannel?.postMessage({
          id,
          dbName: this.dbName,
          op,
          payload,
          from: this.tabId,
        });
      },
    });
  }

  async request<O extends RpcOp>(
    op: O,
    payload: RpcRequest<O>['payload'],
    opts?: { timeoutMs?: number }
  ): Promise<RequestResult<O>> {
    if (this.pageReleased) throw new Error('SQLite page released');
    const generation = this.generation;
    try {
      return await this.requestOnce(op, payload, opts);
    } catch (error: unknown) {
      if (generation !== this.generation) throw error;
      if (
        !isLeaderLostError(error) &&
        !(error instanceof Error && error.name === 'RpcTimeoutError')
      ) {
        throw error;
      }
      await this.teardownOwner();
      const next = await this.tryAcquireOwnership(generation);
      if (generation !== this.generation) throw error;
      if (next === 'owner') await this.becomeOwner();
      else this.role = 'proxy';
      return await this.requestOnce(op, payload, opts);
    }
  }

  onChanged(listener: (notify: DbChangedNotify) => void): () => void {
    this.changeListeners.add(listener);
    return () => {
      this.changeListeners.delete(listener);
    };
  }

  leaveOnUnload(): void {
    this.pageReleased = true;
    this.cancelConnection();
  }

  private cancelConnection(): void {
    this.generation += 1;
    this.connected = false;
    this.stopHeartbeat();
    this.rpcChannel?.close();
    this.rpcChannel = null;
    this.changedChannel?.close();
    this.changedChannel = null;
    for (const entry of this.pending.values()) {
      this.timers.clearTimeout(entry.timerId);
      entry.reject(leaderLostError('Page released'));
    }
    this.pending.clear();
    this.unsubOwnerChanged?.();
    this.unsubOwnerChanged = null;
    this.ownerRuntime?.release();
    this.ownerRuntime = null;
    this.releaseLock?.();
    this.releaseLock = null;
    this.role = null;
  }

  isOwner(): boolean {
    return this.role === 'owner';
  }

  getOwnerRuntime(): OwnerRuntime | null {
    return this.ownerRuntime;
  }
}

export function createLeaderTransport(args: {
  readonly dbName: string;
  readonly timers: Timers;
  readonly tabId: string;
  readonly createOwnerRuntime: TransportOwnerRuntimeFactory;
}): LeaderTransport {
  return new LeaderTransportImpl({
    dbName: args.dbName,
    timers: args.timers,
    tabId: args.tabId,
    createOwnerRuntime: args.createOwnerRuntime,
  });
}
