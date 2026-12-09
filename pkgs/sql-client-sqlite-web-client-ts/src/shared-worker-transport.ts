// @io-wall-ok process platform
import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { Logger } from '@pkgs/logger-shared-ts/logger';
import {
  isDbChanged,
  isRpcResponse,
} from '@pkgs/sql-client-sqlite-web-shared-ts/broker-message-guards';
import type {
  BrokerToTabMessage,
  ConnectResult,
  DbChangedNotify,
  PendingRpc,
  RpcOp,
  RpcRequest,
} from '@pkgs/sql-client-sqlite-web-shared-ts/rpc';
import {
  awaitRpcResponse,
  CONNECT_HANDSHAKE_ATTEMPTS,
  CONNECT_HANDSHAKE_TIMEOUT_MS,
  createRpcIdFactory,
  HEARTBEAT_INTERVAL_MS,
  isRpcTimeoutError,
  settleRpcResponse,
} from '@pkgs/sql-client-sqlite-web-shared-ts/rpc';
import {
  SQL_DB_HOST_PROTOCOL_VERSION,
  sqlDbHostSharedWorkerName,
} from '@pkgs/sql-client-sqlite-web-shared-ts/sql-db-host-protocol';
import { workerScriptLoadError } from '@pkgs/sql-client-sqlite-web-shared-ts/worker-script-load-error';
import type {
  OwnerRuntime,
  TransportOwnerRuntimeFactory,
} from './owner-runtime';

export type WebSqlTransport = {
  connect: () => Promise<ConnectResult>;
  disconnect: () => Promise<void>;
  leaveOnUnload: () => void;
  request: <O extends RpcOp>(
    op: O,
    payload: RpcRequest<O>['payload'],
    opts?: { timeoutMs?: number }
  ) => Promise<unknown>;
  onChanged: (listener: (notify: DbChangedNotify) => void) => () => void;
  isOwner: () => boolean;
  getOwnerRuntime: () => OwnerRuntime | null;
};

export type LivenessLocks = Pick<LockManager, 'request'>;

type HeldLock = { readonly name: string; readonly release: () => void };

const MAX_LIVENESS_SLOTS = 1024;

function tryHoldLock(
  locks: LivenessLocks,
  name: string
): Promise<HeldLock | null> {
  return new Promise((resolve) => {
    void locks.request(name, { ifAvailable: true }, (lock) => {
      if (lock === null) {
        resolve(null);
        return;
      }
      return new Promise<void>((release) => resolve({ name, release }));
    });
  });
}

async function holdLivenessLock(
  locks: LivenessLocks | undefined,
  prefix: string
): Promise<HeldLock | null> {
  if (locks === undefined) return null;
  for (let slot = 1; slot <= MAX_LIVENESS_SLOTS; slot++) {
    const held = await tryHoldLock(locks, `${prefix}:${slot}`);
    if (held !== null) return held;
  }
  throw new Error(
    `No free liveness slot for "${prefix}" among ${MAX_LIVENESS_SLOTS} slots`
  );
}

function defaultLocks(): LivenessLocks | undefined {
  return globalThis.navigator?.locks;
}

const nextTransportOriginId = createRpcIdFactory('origin');

class SharedWorkerTransport implements WebSqlTransport {
  private generation = 0;
  private pageReleased = false;
  private readonly originId = nextTransportOriginId();
  private readonly dbName: string;
  private readonly logger: Logger;
  private readonly timers: Timers;
  private readonly workerUrl: string;
  private readonly protocolVersion: number;
  private readonly createOwnerRuntimeFn: TransportOwnerRuntimeFactory;
  private readonly nextId = createRpcIdFactory('sw');
  private readonly pending = new Map<string, PendingRpc>();
  private readonly changeListeners = new Set<
    (notify: DbChangedNotify) => void
  >();
  private worker: SharedWorker | null = null;
  private port: MessagePort | null = null;
  private role: 'owner' | 'proxy' | null = null;
  private ownerRuntime: OwnerRuntime | null = null;
  private unsubOwnerChanged: (() => void) | null = null;
  private heartbeatTimer: unknown | null = null;
  private connected = false;
  private readonly locks: LivenessLocks | undefined;
  private liveness: HeldLock | null = null;

  constructor(args: {
    readonly dbName: string;
    readonly logger: Logger;
    readonly timers: Timers;
    readonly workerUrl: string;
    readonly createOwnerRuntimeFn: TransportOwnerRuntimeFactory;
    readonly protocolVersion?: number;
    readonly locks?: LivenessLocks;
  }) {
    this.locks = args.locks ?? defaultLocks();
    this.dbName = args.dbName;
    this.logger = args.logger;
    this.timers = args.timers;
    this.workerUrl = args.workerUrl;
    this.createOwnerRuntimeFn = args.createOwnerRuntimeFn;
    this.protocolVersion = args.protocolVersion ?? SQL_DB_HOST_PROTOCOL_VERSION;
  }

  private post(message: BrokerToTabMessage): void {
    this.port?.postMessage(message);
  }

  private async takeOwnership(): Promise<void> {
    const generation = this.generation;
    this.ownerRuntime ??= this.createOwnerRuntimeFn({
      dbName: this.dbName,
      timers: this.timers,
    });
    const runtime = this.ownerRuntime;
    this.role = 'owner';
    try {
      this.unsubOwnerChanged?.();
      this.unsubOwnerChanged = runtime.onChanged((notify) => {
        this.post(notify);
        if (notify.origin === this.originId) return;
        for (const listener of this.changeListeners) listener(notify);
      });
      await runtime.open();
      if (generation !== this.generation) {
        runtime.release();
        throw new Error('SQLite page released');
      }
    } catch (error: unknown) {
      if (generation === this.generation) await this.dropOwnership();
      throw error;
    }
  }

  private async dropOwnership(): Promise<void> {
    this.unsubOwnerChanged?.();
    this.unsubOwnerChanged = null;
    if (this.ownerRuntime !== null) {
      await this.ownerRuntime.close();
      this.ownerRuntime = null;
    }
    if (this.role === 'owner') this.role = 'proxy';
  }

  private async onMessage(message: BrokerToTabMessage): Promise<void> {
    if (isDbChanged(message)) {
      if (message.origin === this.originId) return;
      for (const listener of this.changeListeners) listener(message);
      return;
    }
    if (isRpcResponse(message)) {
      settleRpcResponse(this.pending, message, this.timers);
      return;
    }
    await this.onRpcRequest(message);
  }

  private async onRpcRequest(message: BrokerToTabMessage): Promise<void> {
    if (
      typeof message !== 'object' ||
      message === null ||
      !('op' in message) ||
      typeof message.id !== 'string'
    ) {
      return;
    }
    const request = message;
    if (request.dbName !== this.dbName) return;
    if (request.op === 'becomeOwner') {
      await this.takeOwnership();
      this.post({ id: request.id, ok: true, result: null });
      return;
    }
    if (request.op === 'releaseOwner') {
      await this.dropOwnership();
      this.post({ id: request.id, ok: true, result: null });
      return;
    }
    if (this.role !== 'owner' || this.ownerRuntime === null) return;
    this.post(await this.ownerRuntime.handleRequest(request));
  }

  private rejectAllPending(error: Error): void {
    for (const [, entry] of this.pending) {
      this.timers.clearTimeout(entry.timerId);
      entry.reject(error);
    }
    this.pending.clear();
  }

  private releaseLiveness(): void {
    this.liveness?.release();
    this.liveness = null;
  }

  private async openBrokerPort(generation: number): Promise<ConnectResult> {
    this.releaseLiveness();
    const liveness = await holdLivenessLock(
      this.locks,
      `${sqlDbHostSharedWorkerName(this.protocolVersion)}:page`
    );
    if (generation !== this.generation) {
      liveness?.release();
      throw new Error('SQLite page released');
    }
    this.liveness = liveness;
    this.worker = new SharedWorker(this.workerUrl, {
      name: sqlDbHostSharedWorkerName(this.protocolVersion),
      type: 'module',
    });
    this.worker.onerror = (event) => {
      this.rejectAllPending(workerScriptLoadError(event));
    };
    this.port = this.worker.port;
    this.port.onmessage = (event: MessageEvent<BrokerToTabMessage>) => {
      if (generation === this.generation) void this.onMessage(event.data);
    };
    this.port.start();
    const id = this.nextId();
    return await awaitRpcResponse({
      id,
      op: 'connect',
      pending: this.pending,
      timers: this.timers,
      timeoutMs: CONNECT_HANDSHAKE_TIMEOUT_MS,
      send: () => {
        this.post({
          id,
          dbName: this.dbName,
          op: 'connect',
          payload: liveness === null ? {} : { liveness: liveness.name },
        });
      },
    });
  }

  private abandonBrokerPort(): void {
    this.port?.close();
    this.port = null;
    if (this.worker !== null) this.worker.onerror = null;
    this.worker = null;
    this.releaseLiveness();
  }

  private async attemptBrokerHandshake(
    generation: number
  ): Promise<
    { ok: true; result: ConnectResult } | { ok: false; error: unknown }
  > {
    try {
      return { ok: true, result: await this.openBrokerPort(generation) };
    } catch (error: unknown) {
      if (generation === this.generation) this.abandonBrokerPort();
      return { ok: false, error };
    }
  }

  private async handshakeWithBroker(
    generation: number
  ): Promise<ConnectResult> {
    for (let attempt = 1; attempt < CONNECT_HANDSHAKE_ATTEMPTS; attempt++) {
      const outcome = await this.attemptBrokerHandshake(generation);
      if (outcome.ok) return outcome.result;
      const retryable =
        isRpcTimeoutError(outcome.error) && generation === this.generation;
      if (!retryable) throw outcome.error;
    }
    const finalOutcome = await this.attemptBrokerHandshake(generation);
    if (finalOutcome.ok) return finalOutcome.result;
    throw finalOutcome.error;
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer === null) return;
    this.timers.clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = null;
  }

  private sendHeartbeat(): void {
    this.post({
      id: this.nextId(),
      dbName: this.dbName,
      op: 'heartbeat',
      payload: {},
    });
  }

  async connect(): Promise<ConnectResult> {
    if (this.pageReleased) throw new Error('SQLite page released');
    if (this.connected && this.role !== null) return { role: this.role };
    const generation = this.generation;
    const result = await this.handshakeWithBroker(generation);
    if (generation !== this.generation) throw new Error('SQLite page released');
    this.role = result.role;
    if (result.role === 'owner') await this.takeOwnership();
    if (generation !== this.generation) throw new Error('SQLite page released');
    this.connected = true;
    this.heartbeatTimer = this.timers.setInterval(
      () => this.sendHeartbeat(),
      HEARTBEAT_INTERVAL_MS
    );
    return result;
  }

  async disconnect(): Promise<void> {
    if (!this.connected) {
      this.cancelConnection();
      return;
    }
    this.connected = false;
    this.stopHeartbeat();
    await this.dropOwnership();
    try {
      const id = this.nextId();
      await awaitRpcResponse({
        id,
        op: 'disconnect',
        pending: this.pending,
        timers: this.timers,
        timeoutMs: 5_000,
        send: () => {
          this.post({
            id,
            dbName: this.dbName,
            op: 'disconnect',
            payload: {},
          });
        },
      });
    } catch (error: unknown) {
      this.logger.warn('broker did not acknowledge disconnect', {
        dbName: this.dbName,
        error,
      });
    }
    this.port?.close();
    this.port = null;
    if (this.worker !== null) {
      this.worker.onerror = null;
    }
    this.worker = null;
    this.role = null;
    this.releaseLiveness();
  }

  leaveOnUnload(): void {
    this.pageReleased = true;
    this.cancelConnection();
  }

  private cancelConnection(): void {
    this.generation += 1;
    this.connected = false;
    this.rejectAllPending(new Error('SQLite page released'));
    this.stopHeartbeat();
    if (this.port === null) {
      this.releaseLiveness();
      return;
    }
    this.unsubOwnerChanged?.();
    this.unsubOwnerChanged = null;
    this.ownerRuntime?.release();
    this.ownerRuntime = null;
    if (this.role === 'owner') this.role = 'proxy';
    this.post({
      id: this.nextId(),
      dbName: this.dbName,
      op: 'disconnect',
      payload: {},
    });
    this.releaseLiveness();
  }

  async request<O extends RpcOp>(
    op: O,
    payload: RpcRequest<O>['payload'],
    opts?: { timeoutMs?: number }
  ): Promise<unknown> {
    if (this.pageReleased) throw new Error('SQLite page released');
    if (this.role === 'owner' && this.ownerRuntime !== null) {
      const response = await this.ownerRuntime.handleRequest({
        id: this.nextId(),
        dbName: this.dbName,
        op,
        payload,
        origin: this.originId,
      });
      if (!response.ok) {
        throw Object.assign(new Error(response.error.message), {
          name: response.error.name,
          code: response.error.code,
          stack: response.error.stack,
        });
      }
      return response.result;
    }
    const id = this.nextId();
    return awaitRpcResponse({
      id,
      op,
      pending: this.pending,
      timers: this.timers,
      ...(opts?.timeoutMs !== undefined ? { timeoutMs: opts.timeoutMs } : {}),
      send: () => {
        this.post({
          id,
          dbName: this.dbName,
          op,
          payload,
          origin: this.originId,
        });
      },
    });
  }

  onChanged(listener: (notify: DbChangedNotify) => void): () => void {
    this.changeListeners.add(listener);
    return () => {
      this.changeListeners.delete(listener);
    };
  }

  isOwner(): boolean {
    return this.role === 'owner';
  }

  getOwnerRuntime(): OwnerRuntime | null {
    return this.ownerRuntime;
  }
}

export function createSharedWorkerTransport(args: {
  readonly dbName: string;
  readonly logger: Logger;
  readonly timers: Timers;
  readonly workerUrl: string;
  readonly createOwnerRuntimeFn: TransportOwnerRuntimeFactory;
  readonly protocolVersion?: number;
  readonly locks?: LivenessLocks;
}): WebSqlTransport {
  return new SharedWorkerTransport(args);
}

export function canUseSharedWorker(scope?: {
  readonly SharedWorker?: unknown;
  readonly location?: { readonly protocol?: string };
}): boolean {
  const hasSharedWorker =
    scope !== undefined
      ? typeof scope.SharedWorker !== 'undefined'
      : typeof SharedWorker !== 'undefined';
  if (!hasSharedWorker) return false;
  const protocol =
    scope !== undefined
      ? scope.location?.protocol
      : typeof location !== 'undefined'
        ? location.protocol
        : undefined;
  return (
    protocol === undefined || protocol === 'http:' || protocol === 'https:'
  );
}

export function warmSharedWorkerHost(
  workerUrl: string,
  protocolVersion: number = SQL_DB_HOST_PROTOCOL_VERSION
): void {
  if (!canUseSharedWorker()) return;
  try {
    new SharedWorker(workerUrl, {
      name: sqlDbHostSharedWorkerName(protocolVersion),
      type: 'module',
    }).port.close();
  } catch (error: unknown) {
    console.warn(
      '[warmSharedWorkerHost] SharedWorker warm-up failed; the first connect will start it',
      error
    );
  }
}
