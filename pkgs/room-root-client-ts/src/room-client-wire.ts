import { present } from '@pkgs/assert-root-shared-ts/present';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import { cacheWasInvalidated } from '@pkgs/room-root-shared-ts/cache-invalidation';
import type {
  LogEntry,
  RoomCommandPayload,
  RoomError,
  RoomEvent,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';
import { isSessionExpired } from '@pkgs/room-root-shared-ts/types';
import type {
  ROOM_WIRE_KIND,
  ServerToClientWire,
} from '@pkgs/room-root-shared-ts/wire';
import type { ClientCore } from './room-client-core';
import {
  appendCommitted,
  dropQueued,
  rebase,
  resetCommitted,
  tryFastAck,
} from './room-client-core';
import type { RoomClientPersist } from './room-client-persist';
import type { Receipts } from './room-receipt';

export type WireEnv<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
  Identity,
> = {
  readonly core: ClientCore<S, C, E, Identity>;
  readonly receipts: Receipts;
  readonly persist: RoomClientPersist;
  readonly sendSync: () => void;
  readonly flushOutbound: () => void;
  readonly readmit: () => boolean;
  readonly reportError: (err: RoomError | Error) => void;
  readonly notify: () => void;
};

type AnyWireEnv = WireEnv<RoomState, RoomCommandPayload, RoomEvent, unknown>;
type Welcome = Extract<
  ServerToClientWire,
  { kind: typeof ROOM_WIRE_KIND.welcome }
>;
type Committed = Extract<
  ServerToClientWire,
  { kind: typeof ROOM_WIRE_KIND.committed }
>;
type Rejected = Extract<
  ServerToClientWire,
  { kind: typeof ROOM_WIRE_KIND.rejected }
>;

function resetToEmpty(env: AnyWireEnv): void {
  resetCommitted(env.core);
  env.persist.resetCommitted();
  rebase(env.core);
  env.notify();
}

function invalidateCache(env: AnyWireEnv): void {
  env.receipts.end('invalidated');
  env.core.queue = [];
  env.persist.queueChanged();
  resetToEmpty(env);
  env.sendSync();
}

function unseenEntries(
  entries: readonly LogEntry[],
  lastSeq: number
): LogEntry[] {
  const out: LogEntry[] = [];
  for (let i = 0; i < entries.length; i++) {
    const e = present(entries[i], 'entries[i]');
    if (e.seq > lastSeq) out.push(e);
  }
  return out;
}

type WelcomeDisposition =
  | 'reset'
  | 'redundant'
  | 'behind-without-entries'
  | 'append';

function isRedundantWelcome(msg: Welcome, lastSeq: number): boolean {
  return (
    msg.fromSeq < lastSeq &&
    msg.entries.length > 0 &&
    (msg.entries.at(-1)?.seq ?? 0) <= lastSeq
  );
}

function welcomeDisposition(
  msg: Welcome,
  lastSeq: number,
  suffix: readonly LogEntry[]
): WelcomeDisposition {
  const suffixContiguous =
    suffix.length === 0 || present(suffix[0], 'suffix[0]').seq === lastSeq + 1;
  if (msg.lastSeq < lastSeq || !suffixContiguous) return 'reset';
  if (suffix.length > 0 || msg.lastSeq <= lastSeq) return 'append';
  if (isRedundantWelcome(msg, lastSeq)) return 'redundant';
  return 'behind-without-entries';
}

function applyBehindWelcome(env: AnyWireEnv, msg: Welcome): void {
  const core = env.core;
  if (msg.fromSeq === 0 && core.lastSeq === 0) {
    assert.ok(false, 'welcome lastSeq must match last applied entry seq', {
      lastSeq: core.lastSeq,
      msgLastSeq: msg.lastSeq,
    });
  }
  if (core.lastSeq !== 0) resetToEmpty(env);
  env.sendSync();
}

function appendWelcome(
  env: AnyWireEnv,
  msg: Welcome,
  suffix: readonly LogEntry[]
): void {
  const core = env.core;
  appendCommitted(core, suffix);
  env.persist.appendCommitted(suffix);
  rebase(core);
  if (msg.lastSeq !== core.lastSeq) {
    env.notify();
    env.sendSync();
    return;
  }
  core.synced = true;
  core.hasSyncedState = true;
  env.notify();
  env.flushOutbound();
}

export function applyWelcome(env: AnyWireEnv, msg: Welcome): void {
  if (msg.fromSeq > 0 && cacheWasInvalidated(msg.entries))
    return invalidateCache(env);
  const lastSeq = env.core.lastSeq;
  const suffix = unseenEntries(msg.entries, lastSeq);
  switch (welcomeDisposition(msg, lastSeq, suffix)) {
    case 'reset':
      resetToEmpty(env);
      env.sendSync();
      return;
    case 'redundant':
      return;
    case 'behind-without-entries':
      return applyBehindWelcome(env, msg);
    case 'append':
      return appendWelcome(env, msg, suffix);
  }
}

function ackQueued(env: AnyWireEnv, commandId: string): void {
  if (dropQueued(env.core, commandId) === 'overlay') rebase(env.core);
  env.persist.queueChanged();
}

function appendBatch(
  env: AnyWireEnv,
  { commandId, entries }: Committed,
  suffix: readonly LogEntry[]
) {
  const core = env.core;
  appendCommitted(core, suffix);
  env.persist.appendCommitted(suffix);
  if (
    commandId !== undefined &&
    suffix === entries &&
    tryFastAck(core, commandId, entries)
  ) {
    env.persist.queueChanged();
  } else {
    if (commandId !== undefined) dropQueued(core, commandId);
    rebase(core);
    if (commandId !== undefined) env.persist.queueChanged();
  }
}

export function applyCommitted(env: AnyWireEnv, msg: Committed): void {
  if (cacheWasInvalidated(msg.entries)) return invalidateCache(env);
  const core = env.core;
  const { commandId, entries } = msg;
  const suffix =
    entries[0] !== undefined && entries[0].seq <= core.lastSeq
      ? unseenEntries(entries, core.lastSeq)
      : entries;
  if (suffix.length === 0) {
    if (commandId !== undefined) {
      ackQueued(env, commandId);
      env.receipts.commit(commandId, entries, core.lastSeq);
      env.notify();
    }
    return;
  }
  if (suffix[0]?.seq !== core.lastSeq + 1) {
    core.synced = false;
    env.sendSync();
    env.notify();
    return;
  }
  appendBatch(env, msg, suffix);
  env.receipts.commit(commandId, entries, core.lastSeq);
  env.notify();
}

export function applyRejected(env: AnyWireEnv, msg: Rejected): boolean {
  if (isSessionExpired(msg.error) && env.readmit()) {
    env.core.synced = false;
    env.notify();
    return false;
  }
  if (!msg.commandId.startsWith('signal:')) {
    ackQueued(env, msg.commandId);
    env.receipts.reject(msg.commandId, msg.error);
  }
  env.reportError(msg.error);
  env.notify();
  return true;
}
