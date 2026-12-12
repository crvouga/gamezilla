import type { MessageTag } from '@pkgs/message-shared-ts/message';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import { isMessageEnvelope } from '@pkgs/message-shared-ts/message';
import { MAX_PENDING_OUTBOUND_COMMANDS } from '@pkgs/room-root-shared-ts/bounds';
import type {
  ClientRoomStorage,
  QueuedCommand,
} from '@pkgs/room-root-shared-ts/core-storage';
import { newCommandId } from '@pkgs/room-root-shared-ts/ids';
import type { RoomSignalListener } from '@pkgs/room-root-shared-ts/signals';
import type { ClientTransport } from '@pkgs/room-root-shared-ts/transport';
import type {
  RoomActor,
  RoomCommand,
  RoomCommandPayload,
  RoomError,
  RoomEvent,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';
import { ROOM_ERROR_TYPE } from '@pkgs/room-root-shared-ts/types';
import type {
  ClientToServerWire,
  ServerToClientWire,
} from '@pkgs/room-root-shared-ts/wire';
import {
  parseServerToClientWire,
  ROOM_WIRE_KIND,
  WIRE_VERSION,
} from '@pkgs/room-root-shared-ts/wire';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import type { RoomClientConfig } from './room-client-config';
import type { ClientCore } from './room-client-core';
import {
  appendCommitted,
  applyDispatch,
  assertHydratable,
  createClientCore,
  rebase,
  resetCommitted,
} from './room-client-core';
import type { RoomClientPersist } from './room-client-persist';
import { createRoomClientPersist } from './room-client-persist';
import { readable, OFFLINE_STATUS, type RoomStatus } from './room-readable';
import {pendingReceipt, refused, type CommandReceipt, type CommandResult, type WaitOptions} from './room-receipt';
export type {CommandReceipt,CommandResult,WaitOptions} from './room-receipt';
export {readable, OFFLINE_STATUS, type Readable, type RoomStatus} from './room-readable';
import type { WireEnv } from './room-client-wire';
import {
  applyCommitted,
  applyRejected,
  applyWelcome,
} from './room-client-wire';
import { OptimisticEffectSession } from './room-optimistic-effects';
import { createReadmission } from './room-readmission';
import { RoomSignalSubscriptions } from './room-signal-subscriptions';

export type { RoomClientConfig } from './room-client-config';

const EMPTY_ROSTER: readonly RoomActor[] = Object.freeze([]);

type ServerWire<Kind extends ServerToClientWire['kind']> = Extract<
  ServerToClientWire,
  { kind: Kind }
>;

function connectTransport(
  transport: ClientTransport,
  onError: ((err: RoomError | Error) => void) | undefined
): void {
  const connecting = new Promise<void>((resolve) => {
    resolve(transport.connect());
  });
  void connecting.catch((err: unknown) => {
    onError?.(err instanceof Error ? err : new Error(String(err)));
  });
}

type LiveRefusal = {readonly id: string; readonly error: RoomError};

function commandFrame(cmd: QueuedCommand): ClientToServerWire {
  return {
    v: WIRE_VERSION,
    kind: ROOM_WIRE_KIND.command,
    id: cmd.id,
    ts: cmd.ts,
    payload: cmd.payload,
  };
}

export class RoomClient<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
  Identity,
> {
  static async open<
    S2 extends RoomState,
    C2 extends RoomCommandPayload,
    E2 extends RoomEvent,
    I2,
  >(
    config: RoomClientConfig<S2, C2, E2, I2>
  ): Promise<RoomClient<S2, C2, E2, I2>> {
    const r = new RoomClient(config);
    try {
      await r.hydrateLocal();
    } catch {
      try {
        await config.storage.resetCommitted();
        await r.hydrateLocal();
      } catch {
        r.resetToEmptyLocalState();
      }
    }
    r.attachTransport();
    connectTransport(config.transport, config.onError);
    return r;
  }

  whenReady({timeoutMs = 2000, signal}: WaitOptions = {}): Promise<void> {
    if (this.destroyed) return Promise.reject(new Error('room closed'));
    if (this.core.synced) return Promise.resolve();
    return new Promise<void>((resolve,reject) => {
      const abort = () => finish(new Error('room wait aborted'));
      const stop = this.status.watch(status => {
        if (status.closed) finish(new Error('room closed'));
        else if (status.isSynced) finish();
      });
      const timer = this.timers.setTimeout(() => finish(new Error('timeout waiting for welcome')),timeoutMs);
      const finish = (error?: Error) => {
        this.timers.clearTimeout(timer);
        stop();
        signal?.removeEventListener('abort',abort);
        if (error) reject(error);
        else resolve();
      };
      if (signal?.aborted) abort();
      else signal?.addEventListener('abort',abort);
    });
  }

  private readonly core: ClientCore<S, C, E, Identity>;
  private readonly persist: RoomClientPersist;
  private readonly env: WireEnv<S, C, E, Identity>;
  private readonly storage: ClientRoomStorage;
  private transport: ClientTransport;
  private readmission: ReturnType<typeof createReadmission>;
  private readonly onError: ((err: RoomError | Error) => void) | undefined;
  private readonly clock: Clock;
  private readonly timers: Timers;
  private readonly createId: CreateId;
  private readonly prepareCommand: RoomClientConfig<
    S,
    C,
    E,
    Identity
  >['prepareCommand'];
  private readonly prepareSignal: RoomClientConfig<
    S,
    C,
    E,
    Identity
  >['prepareSignal'];
  private currentStatus: RoomStatus = OFFLINE_STATUS;
  private readonly subscribers = new Set<() => void>();
  private readonly signals = new RoomSignalSubscriptions();
  private readonly receipts = new Map<string, ReturnType<typeof pendingReceipt>>();
  private readonly liveErrors = new Set<(event:LiveRefusal)=>void>();
  private actors: readonly RoomActor[] = EMPTY_ROSTER;
  private readonly listen = (fn: () => void) => {
    if (!this.destroyed) this.subscribers.add(fn);
    return () => { this.subscribers.delete(fn); };
  };
  readonly state = readable(() => this.core.display, this.listen);
  readonly confirmed = readable(() => this.core.committed, this.listen);
  readonly roster = readable(() => this.actors, this.listen);
  readonly status = readable(() => this.currentStatus, this.listen);
  readonly history = readable(() => {
    const core = this.core;
    if (core.logView === null) core.logView = core.entries.slice(); return core.logView;
  }, this.listen);
  readonly diagnostics = {
    pendingIds: () => this.core.queue.map(command => command.id),
    sequence: () => this.core.lastSeq,
  };
  readonly persistence = {
    flush: () => this.persist.flush(),
    load: () => this.loadRecovery(),
    save: (payload: RoomCommandPayload) => this.saveRecovery(payload),
  };
  readonly live = {
    send: (payload: RoomCommandPayload) => this.sendLive(payload),
    watch: (listener:RoomSignalListener) => this.destroyed ? () => {} : this.signals.subscribe(listener),
    on: <P>(tag: MessageTag<P>, listener:(payload:P)=>void) =>
      this.live.watch(message => { if (tag.is(message)) listener(message.payload); }),
    onError: (listener:(event:LiveRefusal)=>void) => {
      if (!this.destroyed) this.liveErrors.add(listener);
      return () => { this.liveErrors.delete(listener); };
    },
  };

  private hasRoster = false;
  private lastError: RoomError | Error | null = null;
  private readonly onDestroy: (() => void) | undefined;
  private destroyed = false;
  private unsubTransport: (() => void) | null = null;
  private unsubHandlers: (() => void) | null = null;

  private constructor(config: RoomClientConfig<S, C, E, Identity>) {
    this.onDestroy = config.onDestroy;
    this.storage = config.storage;
    this.transport = config.transport;
    this.readmission = createReadmission({
      clock: config.clock,
      reconnect: config.transport.reconnect?.bind(config.transport),
    });
    this.onError = config.onError;
    this.clock = config.clock;
    this.timers = config.timers;
    this.createId = config.createId;
    this.prepareCommand = config.prepareCommand;
    this.prepareSignal = config.prepareSignal;
    const handlers = config.effectHandlers ?? [];
    const effects =
      handlers.length === 0
        ? null
        : new OptimisticEffectSession(
            config.topic,
            config.clock,
            handlers,
            (args) => {
              this.submitCommand(args.payload);
            }
          );
    this.core = createClientCore({
      module: config.module,
      identity: config.identity,
      effects,
    });
    this.persist = createRoomClientPersist({
      storage: config.storage,
      readQueue: () => this.core.queue,
      onError: (err) => {
        this.reportError(err);
        this.notify();
      },
    });
    this.env = {
      core: this.core,
      invalidate: () => this.endReceipts("invalidated"),
      persist: this.persist,
      sendSync: () => this.sendSync(),
      flushOutbound: () => this.flushOutbound(),
      readmit: () => this.readmission.ask(),
      reportError: (err) => this.reportError(err),
      notify: () => this.notify(),
    };
    this.captureStatus();
  }

  private loadRecovery() {
    return this.persist.run(async () => {
      const saved = await this.storage.loadLiveState();
      return saved !== null && saved.atSeq <= this.core.lastSeq ? saved : null;
    }, 'read');
  }

  private saveRecovery(payload: RoomCommandPayload): Promise<boolean> {
    const display = this.core.display;
    const atSeq = this.core.lastSeq;
    return this.persist.run(async () => {
      if (
        this.destroyed ||
        display !== this.core.display ||
        atSeq !== this.core.lastSeq
      )
        return false;
      return this.storage.replaceLiveState(atSeq, payload);
    }, 'write');
  }

  private captureStatus(): void {
    const prev = this.currentStatus;
    const isConnected = !this.destroyed && this.transport.isConnected;
    const isSynced = !this.destroyed && this.core.synced;
    const hasRoster = !this.destroyed && this.hasRoster;
    const hasSyncedState = this.core.hasSyncedState;
    if (prev.isConnected === isConnected && prev.isSynced === isSynced &&
      prev.hasRoster === hasRoster && prev.hasSyncedState === hasSyncedState &&
      prev.lastError === this.lastError && prev.closed === this.destroyed) return;
    this.currentStatus = {isConnected,isSynced,hasRoster,hasSyncedState,lastError:this.lastError,closed:this.destroyed};
  }

  private notify(): void {
    this.captureStatus();
    for (const fn of [...this.subscribers]) {
      if (this.subscribers.has(fn)) fn();
    }
  }

  private reportError(err: RoomError | Error): void {
    this.lastError = err;
    this.onError?.(err);
  }

  private resetToEmptyLocalState(): void {
    resetCommitted(this.core);
    this.core.queue.length = 0;
    rebase(this.core);
    this.captureStatus();
  }

  private async hydrateLocal(): Promise<void> {
    const { lastSeq, entries } = await this.storage.loadCommitted();
    assertHydratable(entries);
    const queued = await this.storage.loadQueued();
    resetCommitted(this.core);
    if (entries.length > 0) {
      appendCommitted(this.core, entries);
    } else {
      this.core.lastSeq = Math.max(0, Math.floor(lastSeq));
    }
    this.core.queue = queued;
    rebase(this.core);
    this.captureStatus();
  }

  replaceTransport(transport: ClientTransport): void {
    if (this.destroyed) throw new Error('RoomClient is destroyed');
    if (transport === this.transport) return;
    this.unsubTransport?.();
    this.unsubHandlers?.();
    this.transport.destroy();
    this.transport = transport;
    this.core.hasSyncedState = this.core.synced && this.core.hasSyncedState;
    this.core.synced = false;
    this.actors = EMPTY_ROSTER;
    this.hasRoster = false;
    this.lastError = null;
    this.readmission = createReadmission({
      clock: this.clock,
      reconnect: transport.reconnect?.bind(transport),
    });
    this.attachTransport();
    this.notify();
    connectTransport(transport, this.onError);
  }

  private attachTransport(): void {
    this.unsubTransport = this.transport.subscribe((raw) => {
      this.onWire(raw);
    });
    this.unsubHandlers = this.transport.onHandlers({
      onOpen: () => {
        this.hasRoster = false;
        this.sendSync();
        this.notify();
      },
      onClose: () => {
        this.hasRoster = false;
        this.core.synced = false;
        this.notify();
      },
      onError: (err) => {
        this.reportError(err instanceof Error ? err : new Error(String(err)));
        this.notify();
      },
    });
  }

  private sendSync(): void {
    this.transport.sendJson({
      v: WIRE_VERSION,
      kind: ROOM_WIRE_KIND.sync,
      fromSeq: this.core.lastSeq,
    });
  }

  private flushOutbound(): void {
    if (!this.transport.isConnected || !this.core.synced) return;
    const queue = this.core.queue;
    for (let i = 0; i < queue.length; i++) {
      this.transport.sendJson(commandFrame(present(queue[i], 'queue[i]')));
    }
  }

  private onWire(raw: unknown): void {
    if (this.destroyed) return;
    const msg = parseServerToClientWire(raw);
    if (msg === null) return;
    switch (msg.kind) {
      case ROOM_WIRE_KIND.signal:
        return this.onSignalWire(msg.payload);
      case ROOM_WIRE_KIND.roster:
        return this.onRosterWire(msg.clients);
      case ROOM_WIRE_KIND.welcome:
        return this.onWelcomeWire(msg);
      case ROOM_WIRE_KIND.committed:
        return this.onCommittedWire(msg);
      case ROOM_WIRE_KIND.rejected:
        return this.onRejectedWire(msg);
      default:
        return;
    }
  }

  private onSignalWire(
    payload: ServerWire<typeof ROOM_WIRE_KIND.signal>['payload']
  ): void {
    if (this.core.synced) this.signals.publish(payload);
  }

  private onRosterWire(clients: readonly RoomActor[]): void {
    this.actors = clients;
    this.hasRoster = true;
    this.notify();
  }

  private onWelcomeWire(msg: ServerWire<typeof ROOM_WIRE_KIND.welcome>): void {
    applyWelcome(this.env, msg);
    if (this.core.synced) this.readmission.admitted();
  }

  private onCommittedWire(
    msg: ServerWire<typeof ROOM_WIRE_KIND.committed>
  ): void {
    applyCommitted(this.env, msg);
    const id = msg.commandId;
    if (id === undefined || !this.receipts.has(id)) return;
    // Gap frames trigger resync and stay queued for a deduplicated replay.
    const last = msg.entries.at(-1)?.seq ?? this.core.lastSeq;
    if (last > this.core.lastSeq) return;
    this.settle(id, {kind:'committed',entries:msg.entries,throughSeq:last});
  }

  private onRejectedWire(
    msg: ServerWire<typeof ROOM_WIRE_KIND.rejected>
  ): void {
    if (!applyRejected(this.env, msg)) return;
    if (msg.commandId.startsWith('signal:')) {
      for (const listener of this.liveErrors) listener({id:msg.commandId,error:msg.error});
    } else this.settle(msg.commandId,{kind:'refused',source:'server',error:msg.error});
  }

  private settle(id:string,result:CommandResult):void {
    const pending = this.receipts.get(id);
    this.receipts.delete(id);
    pending?.settle(result);
  }

  private endReceipts(reason:'closed'|'invalidated'):void {
    for (const pending of this.receipts.values()) pending.settle({kind:'unknown',reason});
    this.receipts.clear();
  }

  command(payload: C): CommandReceipt {
    if (this.destroyed) return refused({type:ROOM_ERROR_TYPE.conflict,reason:'room closed'});
    const prepared = this.prepareCommand === undefined ? payload : this.prepareCommand(this.state.read(), payload, this.currentStatus);
    return prepared === null ? refused({type:ROOM_ERROR_TYPE.conflict,reason:'command unavailable'}) : this.submitCommand(prepared);
  }

  private submitCommand(payload: RoomCommandPayload): CommandReceipt {
    if (this.destroyed) return refused({type:ROOM_ERROR_TYPE.conflict,reason:'room closed'});
    if (this.core.queue.length >= MAX_PENDING_OUTBOUND_COMMANDS) {
      const error = { type: ROOM_ERROR_TYPE.rateLimited } as const;
      this.reportError(error);
      this.notify();
      return refused(error);
    }
    const cmd: RoomCommand = {
      id: newCommandId(this.createId),
      ts: this.clock.now(),
      payload,
    };
    const res = applyDispatch(this.core, cmd);
    if (!res.ok) {
      this.reportError(res.error);
      this.notify();
      return refused(res.error);
    }
    const pending = pendingReceipt(cmd.id,this.timers);
    this.receipts.set(cmd.id,pending);
    this.persist.queueChanged();
    this.notify();
    if (this.transport.isConnected && this.core.synced) {
      this.transport.sendJson(commandFrame(cmd));
    }
    return pending.receipt;
  }

  private sendLive(payload: RoomCommandPayload): string | null {
    if (this.destroyed || !this.transport.isConnected || !this.core.synced)
      return null;
    if (!isMessageEnvelope(payload))
      throw new Error('room signal must be a Message envelope');
    const prepared =
      this.prepareSignal === undefined
        ? payload
        : this.prepareSignal(this.state.read(), payload, this.currentStatus);
    if (prepared === null) return null;
    const id = `signal:${newCommandId(this.createId)}`;
    this.transport.sendJson({
      v: WIRE_VERSION,
      kind: ROOM_WIRE_KIND.signal,
      id,
      ts: this.clock.now(),
      payload: prepared,
    });
    return id;
  }

  close(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.endReceipts('closed');
    this.notify();
    this.onDestroy?.();
    this.unsubTransport?.();
    this.unsubTransport = null;
    this.unsubHandlers?.();
    this.unsubHandlers = null;
    this.subscribers.clear();
    this.liveErrors.clear();
    this.signals.clear();
    this.transport.destroy();
  }
}
