import { SpanStatusCode } from '@opentelemetry/api';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import { boundedAttemptsAsync } from '@pkgs/async-root-shared-ts/bounded-iteration';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import { isHttpAbortError } from '@pkgs/http-client-shared-ts/errors';
import { HttpNetworkError } from '@pkgs/http-client-shared-ts/http-network-error';
import { ATTR } from '@pkgs/observability-root-shared-ts/attributes';
import { events } from '@pkgs/observability-root-shared-ts/events';
import { withSpan } from '@pkgs/observability-root-shared-ts/span';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { join } from '@pkgs/sql-root-shared-ts/sql';
import { runSqlChunks } from '@pkgs/sql-root-shared-ts/sql-batches';
import type { AppLifecycle } from '@pkgs/sync-engine-shared-ts/app-lifecycle';
import { MAX_MUTATIONS_BATCH } from '@pkgs/sync-engine-shared-ts/bounds';
import { mutationOriginLink } from '@pkgs/sync-engine-shared-ts/mutation-observability';
import { recordPushApplied } from '@pkgs/sync-engine-shared-ts/push-applied';
import type {
  MutationBatchResponse,
  MutationRequestItem,
  MutationVerdict,
} from '@pkgs/sync-engine-shared-ts/v2';
import { raceUntilAborted } from '@pkgs/sync-engine-snapshots-client-ts/race-until-aborted';
import {
  readPending,
  type StoredMutation,
  toWireRow,
} from '@pkgs/sync-engine-snapshots-client-ts/stored-mutation-rows';
import { fitUploadBatch, oversizedVerdict } from './mutation-upload-batch';
import { clearOptimisticRowsForMutation } from './optimistic-own-rows';
import { SyncHttpPayloadTooLargeError } from './sync-http-payload-too-large-error';
import { parseRateLimitRetryMs } from './sync-http-rate-limit-error';
import { createPendingChangeTiming } from './sync-reachability';
import type { TableChangeBus } from './table-change-bus';
import { validMutationResponse } from './valid-mutation-response';

const BATCH_LIMIT = Math.min(4, MAX_MUTATIONS_BATCH);
const MAX_SQLITE_VARS = 999;
const IDLE_DELAY_MS = 100;
const BACKGROUND_IDLE_DELAY_MS = 10_000;
const ERROR_DELAY_MS = 2_000;
const MAX_ERROR_DELAY_MS = 60_000;
const QUEUE_LOOP_TURNS = Number.MAX_SAFE_INTEGER;

export type MutationUploadRow = MutationRequestItem;

export type MutationUploadVerdict = MutationVerdict;

export type MutationUploadResult = MutationBatchResponse;

export function retainsLocalRowsOnRejection(
  mutation: { readonly retainRowsOnRejection?: boolean | undefined } | undefined
): boolean {
  return mutation?.retainRowsOnRejection === true;
}

export type MutationUploadQueueOptions = {
  readonly db: SqlClient;
  readonly bus: TableChangeBus;
  readonly clientId: () => string;
  readonly postBatch: (
    mutations: readonly MutationUploadRow[]
  ) => Promise<unknown>;
  readonly onError: (error: unknown) => void;
  readonly onCommitted?: (
    ids: readonly string[],
    requiresRepair: boolean
  ) => void;
  readonly onAckFence?: (() => void) | undefined;
  readonly onRejected?: (() => Promise<void>) | undefined;
  readonly retainsLocalRows?:
    | ((mutationName: string) => boolean | Promise<boolean>)
    | undefined;
  readonly timers: Timers;
  readonly lifecycle?: AppLifecycle | undefined;
  readonly now: () => number;
  readonly random?: (() => number) | undefined;
  readonly waitUntilAvailable?:
    | ((signal?: AbortSignal | null) => Promise<void>)
    | undefined;
};

export async function storeRejection(
  tx: SqlClient,
  clientId: string,
  verdict: Extract<MutationUploadVerdict, { status: 'rejected' }>,
  createdAt: string
): Promise<void> {
  const rejectionId = `local:${verdict.mutationId}`;
  await tx.run(sql`
    INSERT INTO sync_engine_write_rejections (
      id, mutation_id, client_id, code, message, meta,
      created_at, updated_at, deleted_at, acknowledged
    )
    VALUES (
      ${rejectionId},
      ${verdict.mutationId},
      ${clientId},
      ${verdict.code},
      ${verdict.message},
      ${verdict.meta === undefined ? null : JSON.stringify(verdict.meta)},
      ${createdAt},
      ${createdAt},
      ${null},
      ${0}
    )
    ON CONFLICT (id) DO UPDATE SET
      code = excluded.code,
      message = excluded.message,
      meta = excluded.meta,
      updated_at = excluded.updated_at,
      deleted_at = NULL
  `);
}

async function markMutationsDeleted(
  tx: SqlClient,
  ids: readonly string[],
  nowIso: string
): Promise<void> {
  await runSqlChunks(ids, Math.max(2, MAX_SQLITE_VARS), async (chunk) => {
    await tx.run(sql`
      UPDATE sync_engine_mutations
      SET deleted_at = ${nowIso}, updated_at = ${nowIso}
      WHERE id IN (${join(chunk.map((id) => sql`${id}`))})
        AND deleted_at IS NULL
    `);
  });
}

async function storeVerdicts(
  options: MutationUploadQueueOptions,
  pending: readonly StoredMutation[],
  result: MutationUploadResult,
  nowIso: string
): Promise<void> {
  const clientId = options.clientId();
  await options.db.transaction(async (tx) => {
    for (const verdict of result.verdicts) {
      if (verdict.status === 'rejected') {
        const origin = pending.find((row) => row.id === verdict.mutationId);
        if (
          origin !== undefined &&
          (await options.retainsLocalRows?.(origin.name)) === true
        ) {
          await clearOptimisticRowsForMutation(tx, verdict.mutationId, nowIso);
        }
        await storeRejection(tx, clientId, verdict, nowIso);
      } else {
        await clearOptimisticRowsForMutation(tx, verdict.mutationId, nowIso);
      }
    }
    await markMutationsDeleted(
      tx,
      result.verdicts.map((v) => v.mutationId),
      nowIso
    );
  });
}

async function recordTopicPushes(
  options: MutationUploadQueueOptions,
  result: MutationUploadResult
): Promise<void> {
  if (result.topicPushSeqs === undefined) return;
  for (const [topic, pushSeq] of Object.entries(result.topicPushSeqs)) {
    await recordPushApplied(options.db, topic, pushSeq, {
      now: options.now,
    });
  }
}

function scheduleRejectedHook(
  options: MutationUploadQueueOptions,
  result: MutationUploadResult
): void {
  if (!result.verdicts.some((verdict) => verdict.status === 'rejected')) return;
  void Promise.resolve()
    .then(() => options.onRejected?.())
    .catch(options.onError);
}

async function recordRejectionSpans(
  pending: readonly StoredMutation[],
  result: MutationUploadResult
): Promise<void> {
  for (const verdict of result.verdicts) {
    if (verdict.status !== 'rejected') continue;
    const origin = pending.find((row) => row.id === verdict.mutationId);
    const link =
      origin === undefined
        ? undefined
        : mutationOriginLink(
            origin.origin_traceparent,
            origin.created_at,
            verdict.mutationId
          );
    await withSpan(
      'mutation.rejected',
      (span) => {
        events.mutationRejected(span, verdict.mutationId);
        span.setStatus({ code: SpanStatusCode.ERROR, message: verdict.code });
      },
      { [ATTR.APP_MUTATION_ID]: verdict.mutationId },
      link === undefined ? undefined : { links: [link] }
    );
  }
}

async function applyUploadResult(
  options: MutationUploadQueueOptions,
  pending: readonly StoredMutation[],
  result: unknown,
  now: () => number
): Promise<MutationUploadResult> {
  if (!validMutationResponse(result, pending.map(toWireRow))) {
    throw new Error('Invalid mutation upload acknowledgement');
  }

  const nowIso = new Date(now()).toISOString();
  if (result.verdicts.some((v) => v.status !== 'rejected')) {
    options.onAckFence?.();
  }
  await storeVerdicts(options, pending, result, nowIso);
  await recordTopicPushes(options, result);
  options.onCommitted?.(
    result.verdicts.map((verdict) => verdict.mutationId),
    result.verdicts.some((verdict) => verdict.status === 'rejected')
  );
  options.bus.emit(['sync_engine_mutations', 'sync_engine_write_rejections']);
  scheduleRejectedHook(options, result);
  await recordRejectionSpans(pending, result);
  return result;
}

export class MutationUploadQueue {
  private running = false;
  private loopPromise: Promise<void> | null = null;
  private wakeWaiter: (() => void) | null = null;
  private pendingWake = false;
  private availabilityAbort: AbortController | null = null;
  private errorAttempts = 0;
  private online = true;
  private disposeLifecycle: (() => void) | null = null;
  private batchLimit = BATCH_LIMIT;
  private readonly sending = new Set<string>();
  private readonly heldBack = new Set<string>();
  private readonly timers: Timers;
  private readonly now: () => number;
  private readonly random: () => number;
  private readonly waited: ReturnType<typeof createPendingChangeTiming>;

  constructor(private readonly options: MutationUploadQueueOptions) {
    this.timers = options.timers;
    this.now = options.now;
    this.random = options.random ?? (() => 0);
    this.waited = createPendingChangeTiming(options.now);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.availabilityAbort = new AbortController();
    this.online = this.options.lifecycle?.isOnline() ?? true;
    if (this.online) this.waited.sendable();
    this.disposeLifecycle =
      this.options.lifecycle?.subscribe((event) => {
        if (event === 'online' || event === 'offline')
          this.setOnline(event === 'online');
        if (event === 'foreground') this.wake();
      }) ?? null;
    this.loopPromise = this.runLoop();
  }

  async stop(): Promise<void> {
    this.running = false;
    this.disposeLifecycle?.();
    this.disposeLifecycle = null;
    this.pendingWake = true;
    this.availabilityAbort?.abort();
    this.wakeWaiter?.();
    await this.loopPromise;
    this.loopPromise = null;
  }

  wake(): void {
    this.pendingWake = true;
    this.wakeWaiter?.();
  }

  async rejectLocally(
    mutationIds: readonly string[],
    refusal: { readonly code: string; readonly message: string }
  ): Promise<void> {
    if (mutationIds.length === 0) return;
    const rows = await this.options.db.query(sql<StoredMutation>`
      SELECT id, name, args, client_id, seq, created_at, origin_traceparent,
        origin_session_id, origin_build_sha
      FROM sync_engine_mutations
      WHERE id IN (${join(mutationIds.map((id) => sql`${id}`))})
        AND deleted_at IS NULL
      ORDER BY seq ASC
    `);
    if (rows.length === 0) return;
    const verdicts = rows.map((row) => ({
      mutationId: row.id,
      status: 'rejected' as const,
      ...refusal,
    }));
    const ack = { ok: true as const, serverTimeMs: this.now(), ackSeq: 0 };
    await applyUploadResult(this.options, rows, { ...ack, verdicts }, this.now);
  }

  private setOnline(value: boolean): void {
    if (this.online === value) return;
    this.online = value;
    this.errorAttempts = 0;
    if (value) this.waited.sendable();
    else this.waited.blocked();
    if (!value) {
      this.availabilityAbort?.abort();
      this.availabilityAbort = new AbortController();
    }
    this.wake();
  }

  private async waitForOnline(): Promise<void> {
    if (!this.running || this.online) return;
    await new Promise<void>((resolve) => {
      this.wakeWaiter = () => {
        this.wakeWaiter = null;
        resolve();
      };
    });
  }

  private idleDelayMs(): number {
    const foreground = this.options.lifecycle?.isForeground() ?? true;
    return foreground ? IDLE_DELAY_MS : BACKGROUND_IDLE_DELAY_MS;
  }

  private consumePendingWake(): boolean {
    if (!this.pendingWake) return false;
    this.pendingWake = false;
    return true;
  }

  private async wait(ms: number): Promise<void> {
    if (!this.running) return;
    if (this.consumePendingWake()) return;
    await new Promise<void>((resolve) => {
      const timer = this.timers.setTimeout(() => {
        this.wakeWaiter = null;
        resolve();
      }, ms);
      this.wakeWaiter = () => {
        this.timers.clearTimeout(timer);
        this.wakeWaiter = null;
        this.pendingWake = false;
        resolve();
      };
    });
  }

  private errorBackoffMs(error: unknown): number {
    const rateMs = parseRateLimitRetryMs(error);
    if (rateMs !== null) return rateMs;
    const base = ERROR_DELAY_MS * 2 ** Math.min(this.errorAttempts, 5);
    const capped = Math.min(MAX_ERROR_DELAY_MS, base);
    const jitter = this.random() * capped * 0.2;
    return Math.floor(capped + jitter);
  }

  private async refuseTooLarge(
    pending: readonly StoredMutation[]
  ): Promise<boolean> {
    if (pending.length > 1) {
      this.batchLimit = Math.max(1, Math.floor(pending.length / 2));
      return true;
    }
    const [row] = pending;
    assert.defined(row, 'oversized mutation batch is empty');
    const verdicts = [oversizedVerdict(row.id)];
    const ack = { ok: true as const, serverTimeMs: this.now(), verdicts };
    await applyUploadResult(
      this.options,
      [row],
      { ...ack, ackSeq: 0 },
      this.now
    );
    return true;
  }

  holdBack(mutationId: string): (() => void) | null {
    if (this.sending.has(mutationId)) return null;
    this.heldBack.add(mutationId);
    return () => {
      this.heldBack.delete(mutationId);
    };
  }

  private beginSending(pending: readonly StoredMutation[]): boolean {
    if (pending.some((row) => this.heldBack.has(row.id))) return false;
    for (const row of pending) this.sending.add(row.id);
    return true;
  }

  private async readQueued(): Promise<readonly StoredMutation[]> {
    const queued = await readPending(
      this.options.db,
      this.options.clientId(),
      this.batchLimit
    );
    assert.ok(
      queued.length <= BATCH_LIMIT,
      'pending mutation batch read bound'
    );
    if (queued.length === 0) this.waited.drained();
    return queued;
  }

  private mayStartSending(signal: AbortSignal | null): boolean {
    return this.running && this.online && signal?.aborted !== true;
  }

  private async drainOnce(): Promise<boolean> {
    const signal = this.availabilityAbort?.signal ?? null;
    const queued = await this.readQueued();
    if (!this.running || queued.length === 0) return false;
    const wire = fitUploadBatch(queued.map(toWireRow));
    if (wire.length === 0) return this.refuseTooLarge(queued.slice(0, 1));
    const pending = queued.slice(0, wire.length);
    await this.options.waitUntilAvailable?.(signal);
    if (!this.mayStartSending(signal)) return false;
    if (!this.beginSending(pending)) return false;
    try {
      return await this.flush(pending, wire, signal);
    } finally {
      for (const row of pending) this.sending.delete(row.id);
    }
  }

  private async flush(
    pending: readonly StoredMutation[],
    wire: readonly MutationUploadRow[],
    signal: AbortSignal | null
  ): Promise<boolean> {
    this.waited.sending(pending);
    const links = pending.flatMap((row) => {
      if (row.origin_traceparent === null) return [];
      const link = mutationOriginLink(
        row.origin_traceparent,
        row.created_at,
        row.id
      );
      return link === undefined ? [] : [link];
    });
    return withSpan(
      'sync.batch.flush',
      async (span) => {
        for (const row of pending) events.mutationSent(span, row.id);
        const result = await raceUntilAborted(
          this.options.postBatch(wire),
          signal
        ).catch((error: unknown) => {
          if (error instanceof SyncHttpPayloadTooLargeError)
            return 'too_large' as const;
          throw error;
        });
        if (result === 'too_large') return this.refuseTooLarge(pending);
        if (result === null || !this.running) return false;
        const applied = await applyUploadResult(
          this.options,
          pending,
          result,
          this.now
        );
        this.waited.acknowledged(applied.verdicts.map((v) => v.mutationId));
        events.syncClockSkewObserved(span, applied.serverTimeMs - this.now());
        for (const verdict of applied.verdicts) {
          events.mutationAcked(span, verdict.mutationId);
        }
        events.syncBatchFlushed(span, pending.length);
        this.errorAttempts = 0;
        this.batchLimit = BATCH_LIMIT;
        return true;
      },
      { [ATTR.APP_SYNC_BATCH_SIZE]: pending.length },
      links.length === 0 ? undefined : { links }
    );
  }

  private async runLoop(): Promise<void> {
    await boundedAttemptsAsync(QUEUE_LOOP_TURNS, async () =>
      (await this.runTurn()) ? undefined : true
    );
  }

  private async runTurn(): Promise<boolean> {
    if (!this.running) return false;
    assert.ok(this.running, 'upload queue event loop');
    if (!this.online) {
      await this.waitForOnline();
      return this.running;
    }
    try {
      this.consumePendingWake();
      const uploaded = await this.drainOnce();
      if (!uploaded) await this.wait(this.idleDelayMs());
    } catch (error) {
      await this.recoverUploadError(error);
    }
    return this.running;
  }

  private async waitForOriginRecovery(): Promise<boolean> {
    this.waited.blocked();
    try {
      await this.options.waitUntilAvailable?.(this.availabilityAbort?.signal);
      if (this.online) this.waited.sendable();
      return this.running;
    } catch (error) {
      if (isHttpAbortError(error)) return this.running;
      throw error;
    }
  }

  private async recoverUploadError(error: unknown): Promise<boolean> {
    if (!this.running) return false;
    if (!this.online) return true;
    this.options.onError(error);
    this.pendingWake = false;
    if (
      error instanceof HttpNetworkError &&
      this.options.waitUntilAvailable !== undefined
    )
      return this.waitForOriginRecovery();
    this.errorAttempts += 1;
    await this.wait(this.errorBackoffMs(error));
    return this.running;
  }
}
