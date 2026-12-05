import { present } from '@pkgs/assert-root-shared-ts/present';
import type {
  ClientRoomStorage,
  QueuedCommand,
} from '@pkgs/room-root-shared-ts/core-storage';
import type { LogEntry } from '@pkgs/room-root-shared-ts/types';

export type RoomClientPersist = {
  readonly appendCommitted: (entries: readonly LogEntry[]) => void;
  readonly resetCommitted: () => void;
  readonly queueChanged: () => void;
  readonly flush: () => Promise<void>;
  readonly run: <T>(
    work: () => Promise<T>,
    kind: 'read' | 'write'
  ) => Promise<T>;
};

type PersistEnv = {
  readonly storage: ClientRoomStorage;
  readonly readQueue: () => readonly QueuedCommand[];
  readonly onError: (err: Error) => void;
};

type PersistState = {
  chain: Promise<void>;
  scheduled: boolean;
  resetPending: boolean;
  appendPending: LogEntry[];
  queueDirty: boolean;
  failure: Error | null;
  writeFailure: Error | null;
};

type PendingBatch = {
  readonly reset: boolean;
  readonly entries: LogEntry[];
  readonly queue: boolean;
};

const MAX_FLUSH_ROUNDS = 1000;

function toError(err: unknown): Error {
  return err instanceof Error ? err : new Error(String(err));
}

function createPersistState(): PersistState {
  return {
    chain: Promise.resolve(),
    scheduled: false,
    resetPending: false,
    appendPending: [],
    queueDirty: false,
    failure: null,
    writeFailure: null,
  };
}

function takePendingBatch(state: PersistState): PendingBatch {
  const batch: PendingBatch = {
    reset: state.resetPending,
    entries: state.appendPending,
    queue: state.queueDirty,
  };
  state.scheduled = false;
  state.resetPending = false;
  state.appendPending = [];
  state.queueDirty = false;
  return batch;
}

async function writePending(
  env: PersistEnv,
  batch: PendingBatch
): Promise<void> {
  if (batch.reset) await env.storage.resetCommitted();
  if (batch.entries.length > 0)
    await env.storage.appendCommitted(batch.entries);
  if (batch.queue) await env.storage.saveQueued(env.readQueue().slice());
}

async function runPending(env: PersistEnv, state: PersistState): Promise<void> {
  await writePending(env, takePendingBatch(state));
  state.failure = null;
  state.writeFailure = null;
}

function recordScheduledFailure(
  env: PersistEnv,
  state: PersistState,
  err: unknown
): void {
  state.failure = toError(err);
  state.writeFailure = state.failure;
  env.onError(state.failure);
}

function scheduleWrite(env: PersistEnv, state: PersistState): void {
  if (state.scheduled) return;
  state.scheduled = true;
  state.chain = state.chain
    .then(() => runPending(env, state))
    .catch((err: unknown) => {
      recordScheduledFailure(env, state, err);
    });
}

function recordSerializedFailure(
  env: PersistEnv,
  state: PersistState,
  kind: 'read' | 'write',
  err: unknown
): void {
  const error = toError(err);
  if (error !== state.failure) env.onError(error);
  state.failure = error;
  if (kind === 'write') state.writeFailure = error;
}

function serializeWork<T>(
  env: PersistEnv,
  state: PersistState,
  work: () => Promise<T>,
  kind: 'read' | 'write'
): Promise<T> {
  const result = state.chain.then(() => {
    if (kind === 'write' && state.writeFailure !== null)
      throw state.writeFailure;
    return work();
  });
  state.chain = result.then(
    () => {
      state.failure = state.writeFailure;
    },
    (err: unknown) => {
      recordSerializedFailure(env, state, kind, err);
    }
  );
  return result;
}

async function settleChain(state: PersistState): Promise<void> {
  for (let round = 0; round < MAX_FLUSH_ROUNDS; round++) {
    const observed = state.chain;
    await observed;
    if (observed === state.chain) return;
  }
  throw new Error('room client persistence did not settle');
}

async function flushState(state: PersistState): Promise<void> {
  await settleChain(state);
  if (state.failure !== null) throw state.failure;
}

export function createRoomClientPersist(args: {
  readonly storage: ClientRoomStorage;
  readonly readQueue: () => readonly QueuedCommand[];
  readonly onError: (err: Error) => void;
}): RoomClientPersist {
  const env: PersistEnv = {
    storage: args.storage,
    readQueue: args.readQueue,
    onError: args.onError,
  };
  const state = createPersistState();
  return {
    appendCommitted: (entries) => {
      for (let i = 0; i < entries.length; i++)
        state.appendPending.push(present(entries[i], 'entries[i]'));
      scheduleWrite(env, state);
    },
    resetCommitted: () => {
      state.resetPending = true;
      state.appendPending = [];
      scheduleWrite(env, state);
    },
    queueChanged: () => {
      state.queueDirty = true;
      scheduleWrite(env, state);
    },
    flush: () => flushState(state),
    run: <T>(work: () => Promise<T>, kind: 'read' | 'write') =>
      serializeWork(env, state, work, kind),
  };
}
