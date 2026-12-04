import type { Timers } from '@pkgs/clock-shared-ts/types';
import { isEqual } from '@pkgs/equal-shared-ts/is-equal';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { canonicalJson } from '@pkgs/sync-engine-shared-ts/canonical';
import type {
  ObservableQuery,
  QueryParams,
  QueryValue,
} from '@pkgs/sync-engine-shared-ts/queries-types';
import type {
  ResultPeriod,
  ResultQueryDef,
} from '@pkgs/sync-engine-shared-ts/result-query';
import {
  InvalidQueryParams,
  parseParamsSync,
} from '@pkgs/sync-engine-shared-ts/standard-schema';
import type { QueryDescription } from './describe-query';
import { describeQuery, scopeOfDescription } from './describe-query';
import type { SnapshotRow } from './query-snapshots';
import {
  parseStoredResultValue,
  SNAPSHOT_COLUMNS,
  touchSnapshotRead,
} from './query-snapshots';
import type {
  QueryState,
  QueryWatch,
  StateInputs,
  StoredSnapshot,
} from './query-state';
import { deriveQueryState } from './query-state';
import type { ScopeActivityStore } from './scope-activity';

export type ScopeSubscriptionSpec = {
  readonly name: string;
  readonly params: Readonly<Record<string, unknown>>;
  readonly version?: number;
  readonly period?: string;
};

export type ScopeSubscription = { readonly unsubscribe: () => void };

export type ObservedWatch<T> = {
  readonly getSnapshot: () => T;
  readonly getHydrated: () => boolean;
  readonly subscribe: (listener: () => void) => () => void;
};

export type ObservedStatus = {
  readonly getSnapshot: () => { readonly online: boolean };
  readonly subscribe: (listener: () => void) => () => void;
};

export type ObserverDeps = {
  readonly subscribeScope: (spec: ScopeSubscriptionSpec) => ScopeSubscription;
  readonly wakeScope: (scope: string) => void;
  readonly activity: ScopeActivityStore;
  readonly watch: <T extends Record<string, unknown>>(
    query: Sql<T>
  ) => ObservedWatch<readonly T[]>;
  readonly status: ObservedStatus;
  readonly now: () => number;
  readonly actorId: () => string;
  readonly timers: Timers;
  readonly touchRead: (scope: string) => Promise<void>;
  readonly onError: (error: unknown) => void;
};

type AnyDef = ObservableQuery;
type ObservedParams = Readonly<Record<string, unknown>>;
type ObservedSpec<D> = {
  readonly definition: D;
  readonly description: QueryDescription;
  readonly params: ObservedParams;
  readonly release: () => void;
};
type Attached = {
  readonly scope: string;
  readonly period: ResultPeriod | null;
  readonly subscription: ScopeSubscription;
  readonly snapshot: ObservedWatch<readonly SnapshotRow[]>;
  readonly rows: ObservedWatch<readonly Record<string, unknown>[]> | null;
  readonly disposers: readonly (() => void)[];
};

function isRecord(value: unknown): value is ObservedParams {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function schemaAccepts(
  schema: ResultQueryDef['result'],
  value: unknown
): boolean {
  const result = schema['~standard'].validate(value);
  return !(result instanceof Promise) && !result.issues;
}

function isQueryValue<D extends AnyDef>(
  def: D,
  value: unknown
): value is QueryValue<D> {
  const contract: AnyDef = def;
  if (contract.storage === 'result')
    return schemaAccepts(contract.result, value);
  return Array.isArray(value) && value.every(isRecord);
}

function isObservedFor<D extends AnyDef>(
  entry: unknown,
  def: D
): entry is ObservedQuery<D> {
  return entry instanceof ObservedQuery && entry.definition === def;
}

function watchOf<D extends AnyDef>(
  observed: ObservedQuery<D>
): QueryWatch<QueryValue<D>> {
  return {
    getSnapshot: observed.getSnapshot,
    subscribe: observed.subscribe,
  };
}

const PENDING_WRITES = sql<{ c: number | string }>`
  SELECT COUNT(*) AS c FROM sync_engine_mutations WHERE deleted_at IS NULL
`;

function snapshotQuery(scope: string): Sql<SnapshotRow> {
  return sql<SnapshotRow>`
    SELECT ${SNAPSHOT_COLUMNS} FROM sync_engine_query_snapshots
    WHERE scope_hash = ${scope} AND deleted_at IS NULL
    LIMIT 1
  `;
}

function storedSnapshot(row: SnapshotRow | undefined): StoredSnapshot | null {
  if (row === undefined) return null;
  const time = (value: string | null): number | null => {
    if (value === null) return null;
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : null;
  };
  return {
    state: row.state,
    validatedAtMs: time(row.validated_at),
    sourceAsOfMs: time(row.source_as_of),
  };
}

class ObservedQuery<D extends AnyDef> {
  private attached: Attached | null = null;
  private readonly listeners = new Set<() => void>();
  private pendingWrites: ObservedWatch<
    readonly { c: number | string }[]
  > | null = null;
  private timer: unknown = null;
  private current: QueryState<QueryValue<D>> = { availability: 'reading' };
  private parsed: {
    readonly raw: string;
    readonly value: QueryValue<D>;
  } | null = null;
  private refs = 0;
  private stopStatus: (() => void) | null = null;
  private readonly timerActions = {
    deadline: (): void => this.onDeadline(),
  };

  readonly definition: D;
  private readonly description: QueryDescription;
  private readonly params: ObservedParams;
  private readonly release: () => void;

  constructor(
    private readonly deps: ObserverDeps,
    spec: ObservedSpec<D>
  ) {
    this.definition = spec.definition;
    this.description = spec.description;
    this.params = spec.params;
    this.release = spec.release;
  }

  getSnapshot = (): QueryState<QueryValue<D>> => this.current;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    this.refs += 1;
    if (this.refs === 1) this.start();
    return () => {
      this.listeners.delete(listener);
      this.refs -= 1;
      if (this.refs === 0) this.stop();
    };
  };

  private start(): void {
    this.attach();
    this.pendingWrites = this.deps.watch(PENDING_WRITES);
    const stopPending = this.pendingWrites.subscribe(() => this.recompute());
    const stopStatus = this.deps.status.subscribe(() => this.recompute());
    this.stopStatus = () => {
      stopPending();
      stopStatus();
    };
    this.recompute();
    this.schedule();
  }

  private stop(): void {
    this.detach();
    this.stopStatus?.();
    this.stopStatus = null;
    this.pendingWrites = null;
    if (this.timer !== null) this.deps.timers.clearTimeout(this.timer);
    this.timer = null;
    this.release();
  }

  private attach(): void {
    const description = this.description;
    const period = description.periodAt(this.deps.now());
    const scope = scopeOfDescription({
      description,
      params: this.params,
      period,
      actorId: this.deps.actorId(),
    });
    const subscription = this.deps.subscribeScope({
      name: description.name,
      params: this.params,
      ...(description.version === null
        ? {}
        : {
            version: description.version,
            ...(period === null ? {} : { period: period.key }),
          }),
    });
    const snapshot = this.deps.watch(snapshotQuery(scope));
    const rows =
      description.read === null
        ? null
        : this.deps.watch(description.read(this.params));
    const disposers = [
      snapshot.subscribe(() => this.recompute()),
      this.deps.activity.subscribe(scope, () => this.recompute()),
      ...(rows === null ? [] : [rows.subscribe(() => this.recompute())]),
    ];
    this.attached = { scope, period, subscription, snapshot, rows, disposers };
    void this.deps.touchRead(scope).catch(this.deps.onError);
  }

  private detach(): void {
    const attached = this.attached;
    if (attached === null) return;
    for (const dispose of attached.disposers) dispose();
    attached.subscription.unsubscribe();
    this.attached = null;
    this.parsed = null;
  }

  private valueOf(
    row: SnapshotRow | undefined,
    attached: Attached
  ): StateInputs<QueryValue<D>>['value'] {
    if (row === undefined) return { ok: false };
    if (attached.rows !== null) {
      const rows = attached.rows.getSnapshot();
      return row.state === 'present' && isQueryValue(this.definition, rows)
        ? { ok: true, value: rows }
        : { ok: false };
    }
    if (this.parsed !== null && this.parsed.raw === row.value)
      return { ok: true, value: this.parsed.value };
    const parsed = parseStoredResultValue(row);
    if (
      !parsed.ok ||
      row.value === null ||
      !isQueryValue(this.definition, parsed.value)
    )
      return { ok: false };
    this.parsed = { raw: row.value, value: parsed.value };
    return { ok: true, value: parsed.value };
  }

  private recompute(): void {
    const attached = this.attached;
    if (attached === null) return;
    const row = attached.snapshot.getSnapshot()[0];
    const hydrated =
      attached.snapshot.getHydrated() &&
      (attached.rows?.getHydrated() ?? true) &&
      (this.pendingWrites?.getHydrated() ?? false);
    const next = deriveQueryState<QueryValue<D>>({
      hydrated,
      snapshot: storedSnapshot(row),
      value: this.valueOf(row, attached),
      activity: this.deps.activity.get(attached.scope),
      online: this.deps.status.getSnapshot().online,
      nowMs: this.deps.now(),
      staleAfterMs: this.description.staleAfterMs,
      pendingWrites: Number(this.pendingWrites?.getSnapshot()[0]?.c ?? 0),
    });
    if (isEqual(next, this.current)) return;
    this.current = next;
    for (const listener of [...this.listeners]) listener();
  }

  private schedule(): void {
    if (this.timer !== null) this.deps.timers.clearTimeout(this.timer);
    this.timer = null;
    const attached = this.attached;
    if (attached === null) return;
    const nowMs = this.deps.now();
    const staleAfterMs = this.description.staleAfterMs;
    const state = this.current;
    const staleAt =
      state.availability === 'available' && state.freshness.status === 'fresh'
        ? state.freshness.validatedAtMs + staleAfterMs + 1
        : nowMs + staleAfterMs;
    const deadline = Math.min(attached.period?.endsAtMs ?? Infinity, staleAt);
    this.timer = this.deps.timers.setTimeout(
      this.timerActions.deadline,
      Math.max(1, deadline - nowMs)
    );
  }

  private onDeadline(): void {
    this.timer = null;
    const attached = this.attached;
    if (attached === null) return;
    const nowMs = this.deps.now();
    if (attached.period !== null && nowMs >= attached.period.endsAtMs) {
      this.detach();
      this.attach();
    } else {
      this.deps.wakeScope(attached.scope);
    }
    this.recompute();
    this.schedule();
  }
}

export type QueryObservers = {
  readonly open: <D extends AnyDef>(
    def: D,
    params: QueryParams<D>
  ) => QueryWatch<QueryValue<D>>;
};

export function createQueryObservers(deps: ObserverDeps): QueryObservers {
  const open = new Map<string, unknown>();
  return {
    open<D extends AnyDef>(
      def: D,
      params: QueryParams<D>
    ): QueryWatch<QueryValue<D>> {
      const parsed = parseParamsSync(def, params);
      if (!isRecord(parsed))
        throw new InvalidQueryParams(def.name, 'expected an object of params');
      const description = describeQuery(def);
      const key = `${description.name}\0${String(description.version)}\0${canonicalJson(parsed)}`;
      const cached = open.get(key);
      if (isObservedFor(cached, def)) return watchOf(cached);
      const created = new ObservedQuery<D>(deps, {
        definition: def,
        description,
        params: parsed,
        release: () => {
          if (open.get(key) === created) open.delete(key);
        },
      });
      open.set(key, created);
      return watchOf(created);
    },
  };
}

const TOUCH_READ_THROTTLE_MS = 60_000;
const MAX_TOUCH_HISTORY = 256;

export function createEngineObservers(args: {
  readonly db: SqlClient;
  readonly runtime: {
    readonly subscribe: (spec: ScopeSubscriptionSpec) => ScopeSubscription;
    readonly wakeScope: (scope: string) => void;
    readonly activity: ScopeActivityStore;
  };
  readonly watch: ObserverDeps['watch'];
  readonly status: ObservedStatus;
  readonly now: () => number;
  readonly timers: Timers;
  readonly actorId: () => string;
  readonly onError: (error: unknown) => void;
}): QueryObservers {
  const lastTouched = new Map<string, number>();
  return createQueryObservers({
    subscribeScope: (spec) => args.runtime.subscribe(spec),
    wakeScope: (scope) => args.runtime.wakeScope(scope),
    activity: args.runtime.activity,
    watch: args.watch,
    status: args.status,
    now: args.now,
    actorId: args.actorId,
    timers: args.timers,
    touchRead: (scope) => {
      const nowMs = args.now();
      const previous = lastTouched.get(scope);
      if (previous !== undefined && nowMs - previous < TOUCH_READ_THROTTLE_MS) {
        return Promise.resolve();
      }
      lastTouched.delete(scope);
      if (lastTouched.size >= MAX_TOUCH_HISTORY) {
        const oldest = lastTouched.keys().next().value;
        if (oldest !== undefined) lastTouched.delete(oldest);
      }
      lastTouched.set(scope, nowMs);
      return touchSnapshotRead(args.db, scope, new Date(nowMs).toISOString());
    },
    onError: args.onError,
  });
}
