import type { Assert } from '@pkgs/assert-root-shared-ts/assert';
import { hotAssert } from '@pkgs/assert-root-shared-ts/hot-asserts';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { isNamespacedKeyword } from '@pkgs/keyword-shared-ts/keyword';
import { isMessageEnvelope } from '@pkgs/message-shared-ts/message';
import { RoomCacheInvalidated } from '@pkgs/room-root-shared-ts/cache-invalidation';
import type { QueuedCommand } from '@pkgs/room-root-shared-ts/core-storage';
import { plainDeepEqual } from '@pkgs/room-root-shared-ts/plain-deep-equal';
import { RoomEventWithheld } from '@pkgs/room-root-shared-ts/private-events';
import type {
  HandleResult,
  LogEntry,
  RoomCommand,
  RoomCommandPayload,
  RoomEvent,
  RoomModule,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';
import { roomAttrNamespace } from './room-meta';
import type { OptimisticEffectSession } from './room-optimistic-effects';

export type ClientCore<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
  Identity,
> = {
  readonly module: RoomModule<S, C, E, Identity>;
  readonly identity: Identity;
  readonly effects: OptimisticEffectSession | null;
  readonly optimistic: Map<string, E[]>;
  readonly validatedKeys: Set<string> | null;
  committed: S;
  display: S;
  entries: LogEntry<E>[];
  lastSeq: number;
  queue: QueuedCommand[];
  synced: boolean;
  hasSyncedState: boolean;
  logView: readonly LogEntry<E>[] | null;
};

export function createClientCore<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
  Identity,
>(args: {
  readonly module: RoomModule<S, C, E, Identity>;
  readonly identity: Identity;
  readonly effects: OptimisticEffectSession | null;
}): ClientCore<S, C, E, Identity> {
  const initial = args.module.commands.initialState();
  const core: ClientCore<S, C, E, Identity> = {
    module: args.module,
    identity: args.identity,
    effects: args.effects,
    optimistic: new Map(),
    validatedKeys: hotAssert().isEnabled() ? new Set() : null,
    committed: initial,
    display: initial,
    entries: [],
    lastSeq: 0,
    queue: [],
    synced: false,
    hasSyncedState: false,
    logView: null,
  };
  validateStateKeys(core, initial);
  return core;
}

export function validateStateKeys(
  core: ClientCore<RoomState, RoomCommandPayload, RoomEvent, unknown>,
  state: RoomState
): void {
  const cache = core.validatedKeys;
  if (cache === null) return;
  const a: Assert = hotAssert();
  a.ok(
    state !== null && typeof state === 'object' && !Array.isArray(state),
    'Tiger: room module state must be a plain record'
  );
  const keys = Object.keys(state);
  for (let i = 0; i < keys.length; i++) {
    const k = present(keys[i], 'keys[i]');
    if (cache.has(k)) continue;
    a.ok(
      !roomAttrNamespace.ownsKey(k),
      'Tiger: domain room module state must not use room/* keys (reserved for RoomMetaAttr)',
      { k }
    );
    a.ok(
      isNamespacedKeyword(k),
      'Tiger: room module state keys must be Clojure-style namespaced keywords (prefix/local)',
      { k }
    );
    cache.add(k);
  }
}

function queuedCommandModule<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
  Identity,
>(
  core: ClientCore<S, C, E, Identity>
): RoomModule<S, RoomCommandPayload, E, Identity> {
  return core.module;
}

function reduceAll<S extends RoomState, E extends RoomEvent>(
  module: RoomModule<S, RoomCommandPayload, E, unknown>,
  state: S,
  events: readonly E[]
): S {
  let s = state;
  for (let i = 0; i < events.length; i++)
    s = module.commands.applyEvent(s, present(events[i], 'events[i]'));
  return s;
}

export function assertHydratable(entries: readonly LogEntry[]): void {
  for (const [index, entry] of entries.entries()) {
    if (!isMessageEnvelope(entry.event)) {
      throw new Error(
        `persisted committed entry must carry a valid message envelope (seq=${String(entry.seq)})`
      );
    }
    if (entry.seq !== index + 1) {
      throw new Error(
        `persisted committed log must be contiguous from seq 1 (index=${String(index)} seq=${String(entry.seq)})`
      );
    }
  }
}

export function appendCommitted<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
  Identity,
>(core: ClientCore<S, C, E, Identity>, batch: readonly LogEntry<E>[]): void {
  if (batch.length === 0) return;
  const a: Assert = hotAssert();
  let state = core.committed;
  let lastSeq = core.lastSeq;
  for (let i = 0; i < batch.length; i++) {
    const e = present(batch[i], 'batch[i]');
    a.ok(
      e.seq === lastSeq + 1,
      'log entries must extend lastSeq contiguously',
      { lastSeq, got: e.seq }
    );
    if (!RoomCacheInvalidated.is(e.event) && !RoomEventWithheld.is(e.event))
      state = core.module.commands.applyEvent(state, e.event);
    core.entries.push(e);
    lastSeq = e.seq;
  }
  core.committed = state;
  core.lastSeq = lastSeq;
  core.logView = null;
  validateStateKeys(core, state);
}

export function resetCommitted<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
  Identity,
>(core: ClientCore<S, C, E, Identity>): void {
  core.committed = core.module.commands.initialState();
  core.entries = [];
  core.lastSeq = 0;
  core.synced = false;
  core.hasSyncedState = false;
  core.logView = null;
}

function queueIds(queue: readonly QueuedCommand[]): string[] {
  const ids = new Array<string>(queue.length);
  for (let i = 0; i < queue.length; i++)
    ids[i] = present(queue[i], 'queue[i]').id;
  return ids;
}

export function rebase<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
  Identity,
>(core: ClientCore<S, C, E, Identity>): void {
  const { queue, optimistic, effects } = core;
  const module = queuedCommandModule(core);
  optimistic.clear();
  effects?.clear();
  let display = core.committed;
  for (let i = 0; i < queue.length; i++) {
    const q = present(queue[i], 'queue[i]');
    const res = module.commands.handleCommand(display, q, core.identity);
    if (!res.ok) continue;
    optimistic.set(q.id, res.events);
    effects?.remember(q.id, res.effects ?? []);
    display = reduceAll(module, display, res.events);
  }
  core.display = display;
  validateStateKeys(core, display);
  if (effects !== null) void effects.refresh(queueIds(queue));
}

export function applyDispatch<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
  Identity,
>(core: ClientCore<S, C, E, Identity>, cmd: RoomCommand): HandleResult<E> {
  const module = queuedCommandModule(core);
  const res = module.commands.handleCommand(core.display, cmd, core.identity);
  if (!res.ok) return res;
  const effects = res.effects ?? [];
  if (effects.length > 0 && core.effects === null) {
    throw new Error(
      'Tiger: handle produced effects but RoomClient has no effectHandlers'
    );
  }
  const display = reduceAll(module, core.display, res.events);
  core.display = display;
  validateStateKeys(core, display);
  core.queue.push(cmd);
  core.optimistic.set(cmd.id, res.events);
  if (core.effects !== null) void core.effects.applyNew(cmd.id, effects);
  return res;
}

export type DropOutcome = 'absent' | 'no-overlay' | 'overlay';

export function dropQueued<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
  Identity,
>(core: ClientCore<S, C, E, Identity>, commandId: string): DropOutcome {
  const queue = core.queue;
  let index = -1;
  for (let i = 0; i < queue.length; i++) {
    if (present(queue[i], 'queue[i]').id === commandId) {
      index = i;
      break;
    }
  }
  const hadOverlay = core.optimistic.delete(commandId);
  core.effects?.forget(commandId);
  if (index === -1) return 'absent';
  queue.splice(index, 1);
  return hadOverlay ? 'overlay' : 'no-overlay';
}

export function tryFastAck<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
  Identity,
>(
  core: ClientCore<S, C, E, Identity>,
  commandId: string,
  entries: readonly LogEntry<E>[]
): boolean {
  const head = core.queue[0];
  if (head === undefined || head.id !== commandId) return false;
  const predicted = core.optimistic.get(commandId);
  if (predicted === undefined || predicted.length !== entries.length) {
    return false;
  }
  for (let i = 0; i < entries.length; i++) {
    if (!plainDeepEqual(predicted[i], present(entries[i], 'entries[i]').event))
      return false;
  }
  core.queue.shift();
  core.optimistic.delete(commandId);
  const effects = core.effects;
  if (effects !== null) {
    effects.forget(commandId);
    void effects.refresh(queueIds(core.queue));
  }
  return true;
}
