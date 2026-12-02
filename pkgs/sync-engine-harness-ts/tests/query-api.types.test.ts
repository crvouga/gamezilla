import { describe, expect, test } from 'bun:test';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import {
  authorLeaderboard,
  folderNotes,
  folderSummary,
  notesTotal,
} from '@pkgs/sync-engine-harness-ts/result-queries';
import type {
  ObservableQuery,
  QueryParams,
  QueryValue,
} from '@pkgs/sync-engine-shared-ts/queries-types';
import { paramsSchemaOf } from '@pkgs/sync-engine-shared-ts/standard-schema';
import type { QueryState } from '@pkgs/sync-engine-snapshots-client-ts/query-state';

type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false;
function assertType<_T extends true>(): void {}

type IsReadonly<T, K extends keyof T> = Equals<
  { readonly [Q in K]: T[Q] },
  Pick<T, K>
>;
type HasKey<T, K extends string> = K extends keyof T ? true : false;
type AcceptsParams<D, P> = P extends QueryParams<D> ? true : false;
type AcceptsDefinition<D> = D extends ObservableQuery ? true : false;

assertType<Equals<QueryParams<typeof folderSummary>, { folderId: string }>>();
assertType<
  Equals<
    QueryValue<typeof folderSummary>,
    { title: string | null; notes: number; characters: number }
  >
>();
assertType<Equals<QueryValue<typeof notesTotal>, number>>();
assertType<
  Equals<
    QueryValue<typeof folderNotes>,
    readonly { id: string; title: string; body: string }[]
  >
>();
assertType<Equals<QueryParams<typeof folderNotes>, { folderId: string }>>();

type EngineKeys = keyof SyncEngine;
assertType<
  Equals<
    Extract<
      EngineKeys,
      `${string}esult${string}` | `${string}napshot${string}`
    >,
    never
  >
>();

function consumerExamples(): void {
  const summary = createQuery(folderSummary, () => ({ folderId: 'f1' }));
  assertType<
    Equals<
      ReturnType<typeof summary>,
      QueryState<{ title: string | null; notes: number; characters: number }>
    >
  >();

  const total = createQuery(notesTotal, () => ({}));
  const board = createQuery(authorLeaderboard, () => ({ top: 10 }));
  const rows = createQuery(folderNotes, () => ({ folderId: 'f1' }));
  const legacy = createQuery(() => sql<{ id: string }>`SELECT id FROM notes`);
  assertType<
    Equals<ReturnType<typeof legacy.rows>, readonly { id: string }[]>
  >();
  assertType<Equals<ReturnType<typeof legacy.isLoading>, boolean>>();

  const state = board();
  if (state.availability === 'available') {
    const first = state.value.entries[0];
    assertType<
      Equals<
        typeof first,
        { rank: number; id: string; score: number } | undefined
      >
    >();
    assertType<Equals<typeof state.freshness.status, 'fresh' | 'stale'>>();
    assertType<IsReadonly<typeof state, 'availability'>>();
    assertType<IsReadonly<typeof state.freshness, 'status'>>();
    assertType<IsReadonly<typeof state, 'pendingWrites'>>();
    assertType<Equals<HasKey<ReturnType<typeof total>, 'entries'>, false>>();
  }
  void rows;

  assertType<
    Equals<AcceptsParams<typeof folderSummary, { folderId: number }>, false>
  >();
  assertType<Equals<AcceptsParams<typeof folderSummary, {}>, false>>();
  assertType<
    Equals<AcceptsParams<typeof folderSummary, { folderId: string }>, true>
  >();
  assertType<
    Equals<
      HasKey<
        Extract<QueryState<number>, { availability: 'not_downloaded' }>,
        'value'
      >,
      false
    >
  >();
  assertType<Equals<AcceptsDefinition<{ name: string }>, false>>();
  assertType<Equals<AcceptsDefinition<typeof notesTotal>, true>>();
}

function describeState(state: QueryState<number>): string {
  switch (state.availability) {
    case 'reading':
      return 'reading';
    case 'not_downloaded':
      return state.sync.kind;
    case 'denied':
      return 'denied';
    case 'available':
      return String(state.value);
    default: {
      const unreachable: never = state;
      return unreachable;
    }
  }
}

describe('query definition and consumer types', () => {
  test('the examples above are compile-checked by tc; this keeps them linked', () => {
    expect(typeof consumerExamples).toBe('function');
    expect(describeState({ availability: 'denied' })).toBe('denied');
  });

  test('definitions validate parameters at runtime through their schema', () => {
    expect(
      paramsSchemaOf(folderSummary)['~standard'].validate({ folderId: 'f' })
    ).toEqual({
      value: { folderId: 'f' },
    });
    const bad = paramsSchemaOf(folderSummary)['~standard'].validate({
      folderId: 3,
    });
    expect(bad).toHaveProperty('issues');
    const stripped = paramsSchemaOf(authorLeaderboard)['~standard'].validate({
      top: 3,
      extra: true,
    });
    expect(stripped).toEqual({ value: { top: 3 } });
    const result = folderSummary.result['~standard'].validate({
      title: null,
      notes: -1,
      characters: 0,
    });
    expect(result).toHaveProperty('issues');
  });
});
