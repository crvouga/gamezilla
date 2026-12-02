import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { BlobTransport } from '@pkgs/sync-engine-results-shared-ts/blob-wire';
import type { AppLifecycle } from '@pkgs/sync-engine-shared-ts/app-lifecycle';
import type { BlobRefusalCode } from '@pkgs/sync-engine-shared-ts/failures';
import { BlobRefusedError } from '@pkgs/sync-engine-shared-ts/failures';
import { markBlobInterrupted } from './blob-interruption';
import { collectOrphanBlobs } from './blob-release';
import { sendBlob } from './blob-send';
import { haltingBlobTransport, UploadHalted } from './halting-blob-transport';
import type { StagedBlobRow } from './staged-blobs';
import { markStagedFailed } from './staged-blobs';

const ERROR_DELAY_MS = 2_000;
const MAX_ERROR_DELAY_MS = 60_000;
const MAX_UPLOAD_TURNS = Number.MAX_SAFE_INTEGER;

export type BlobUploaderDeps = {
  readonly db: SqlClient;
  readonly transport: BlobTransport;
  readonly timers: Timers;
  readonly now: () => number;
  readonly random: () => number;
  readonly lifecycle: AppLifecycle | undefined;
  readonly changed: () => void;
  readonly onReady: () => void;
  readonly onFailed: (
    mutationIds: readonly string[],
    code: BlobRefusalCode
  ) => Promise<void>;
  readonly onError: (error: unknown) => void;
};

export type BlobUploader = {
  readonly start: () => void;
  readonly stop: () => Promise<void>;
  readonly wake: () => void;
};

async function nextBlob(db: SqlClient): Promise<StagedBlobRow | undefined> {
  const [row] = await db.query(sql<StagedBlobRow>`
    SELECT b.blob_id, b.content_type, b.size, b.sha256, b.chunk_count,
      b.uploaded_bytes, b.state, b.error_code, b.created_at
    FROM sync_engine_staged_blobs b
    WHERE b.state = ${'pending'}
      AND EXISTS (
        SELECT 1 FROM sync_engine_staged_mutation_blobs l
        WHERE l.blob_id = b.blob_id
      )
    ORDER BY b.created_at ASC, b.blob_id ASC
    LIMIT 1
  `);
  return row;
}

async function failBlob(
  deps: BlobUploaderDeps,
  blob: StagedBlobRow,
  code: BlobRefusalCode
): Promise<void> {
  const linked = await deps.db.query(sql<{ mutation_id: string }>`
    SELECT mutation_id FROM sync_engine_staged_mutation_blobs
    WHERE blob_id = ${blob.blob_id}
  `);
  await markStagedFailed(deps.db, blob.blob_id, code, deps.now());
  deps.changed();
  await deps.onFailed(
    linked.map((row) => row.mutation_id),
    code
  );
}

type Waiter = {
  readonly wake: () => void;
  readonly sleep: (ms: number | null) => Promise<void>;
  readonly clearPending: () => void;
};

function createWaiter(timers: Timers, isRunning: () => boolean): Waiter {
  let pendingWake = false;
  let waiter: (() => void) | null = null;
  return {
    wake() {
      pendingWake = true;
      waiter?.();
    },
    clearPending() {
      pendingWake = false;
    },
    async sleep(ms) {
      if (!isRunning() || pendingWake) {
        pendingWake = false;
        return;
      }
      await new Promise<void>((resolve) => {
        const timer =
          ms === null
            ? null
            : timers.setTimeout(() => {
                waiter = null;
                resolve();
              }, ms);
        waiter = () => {
          if (timer !== null) timers.clearTimeout(timer);
          waiter = null;
          pendingWake = false;
          resolve();
        };
      });
    },
  };
}

function backoffMs(attempts: number, random: () => number): number {
  const base = Math.min(
    MAX_ERROR_DELAY_MS,
    ERROR_DELAY_MS * 2 ** Math.min(attempts, 5)
  );
  return Math.floor(base + random() * base * 0.2);
}

type UploadState = {
  running: boolean;
  online: boolean;
  errorAttempts: number;
  halt: AbortController;
};

async function uploadNext(
  deps: BlobUploaderDeps,
  state: UploadState
): Promise<boolean> {
  const blob = await nextBlob(deps.db);
  if (blob === undefined) return false;
  try {
    const sent = await sendBlob(
      {
        ...deps,
        transport: haltingBlobTransport(deps.transport, state.halt.signal),
        isActive: () => state.running && state.online,
      },
      blob
    );
    if (sent) {
      state.errorAttempts = 0;
      deps.onReady();
    }
    return sent;
  } catch (error) {
    if (error instanceof BlobRefusedError && error.code !== 'blob_incomplete') {
      await failBlob(deps, blob, error.code);
      return true;
    }
    if (!(error instanceof UploadHalted) && state.running && state.online) {
      await markBlobInterrupted(deps.db, blob.blob_id, deps.now());
      deps.changed();
    }
    throw error;
  }
}

async function uploadLoop(
  deps: BlobUploaderDeps,
  state: UploadState,
  waiter: Waiter
): Promise<void> {
  await collectOrphanBlobs(deps.db, deps.now()).catch(deps.onError);
  for (let turn = 0; turn < MAX_UPLOAD_TURNS && state.running; turn++) {
    if (!state.online) {
      await waiter.sleep(null);
      continue;
    }
    waiter.clearPending();
    try {
      if (await uploadNext(deps, state)) continue;
      await waiter.sleep(null);
    } catch (error) {
      if (!state.running) return;
      if (!state.online || error instanceof UploadHalted) continue;
      deps.onError(error);
      state.errorAttempts += 1;
      waiter.clearPending();
      await waiter.sleep(backoffMs(state.errorAttempts, deps.random));
    }
  }
}

export function createBlobUploader(deps: BlobUploaderDeps): BlobUploader {
  const state: UploadState = {
    running: false,
    online: true,
    errorAttempts: 0,
    halt: new AbortController(),
  };
  const waiter = createWaiter(deps.timers, () => state.running);
  let loop: Promise<void> | null = null;
  let disposeLifecycle: (() => void) | null = null;
  return {
    start() {
      if (state.running) return;
      state.running = true;
      state.halt = new AbortController();
      state.online = deps.lifecycle?.isOnline() ?? true;
      disposeLifecycle =
        deps.lifecycle?.subscribe((event) => {
          if (event !== 'online' && event !== 'offline') return;
          state.online = event === 'online';
          state.errorAttempts = 0;
          if (state.online) state.halt = new AbortController();
          else state.halt.abort();
          waiter.wake();
        }) ?? null;
      loop = uploadLoop(deps, state, waiter);
    },
    async stop() {
      state.running = false;
      state.halt.abort();
      disposeLifecycle?.();
      disposeLifecycle = null;
      waiter.wake();
      await loop;
      loop = null;
    },
    wake: waiter.wake,
  };
}
