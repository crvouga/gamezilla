import { describe, expect, test } from 'bun:test';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import type {
  QueryState,
  StateInputs,
  StoredSnapshot,
} from '@pkgs/sync-engine-snapshots-client-ts/query-state';
import {
  deriveFreshness,
  deriveQueryState,
  deriveSyncState,
} from '@pkgs/sync-engine-snapshots-client-ts/query-state';
import type { ScopeActivity } from '@pkgs/sync-engine-snapshots-client-ts/scope-activity';
import fc from 'fast-check';

const IDLE: ScopeActivity = {
  refreshing: false,
  retryAfterMs: null,
  failure: null,
};

const arbActivity: fc.Arbitrary<ScopeActivity> = fc.record({
  refreshing: fc.boolean(),
  retryAfterMs: fc.option(fc.integer({ min: 1, max: 60_000 }), { nil: null }),
  failure: fc.option(fc.constantFrom('incompatible', 'invalid', 'error'), {
    nil: null,
  }),
});

const present: StoredSnapshot = {
  state: 'present',
  validatedAtMs: 1_000,
  sourceAsOfMs: null,
};

function inputs(
  overrides: Partial<StateInputs<number>> = {}
): StateInputs<number> {
  return {
    hydrated: true,
    snapshot: present,
    value: { ok: true, value: 7 },
    activity: IDLE,
    online: true,
    nowMs: 1_000,
    staleAfterMs: 500,
    pendingWrites: 0,
    ...overrides,
  };
}

describe('deriveSyncState', () => {
  test('failure outranks offline, offline outranks refreshing and retrying', () => {
    expect(
      deriveSyncState(
        { ...IDLE, failure: 'incompatible', refreshing: true },
        false
      )
    ).toEqual({ kind: 'failed', reason: 'incompatible' });
    expect(deriveSyncState({ ...IDLE, refreshing: true }, false)).toEqual({
      kind: 'offline',
    });
    expect(
      deriveSyncState({ ...IDLE, refreshing: true, retryAfterMs: 5 }, true)
    ).toEqual({
      kind: 'refreshing',
    });
    expect(deriveSyncState({ ...IDLE, retryAfterMs: 250 }, true)).toEqual({
      kind: 'retrying',
      retryAfterMs: 250,
    });
    expect(deriveSyncState(IDLE, true)).toEqual({ kind: 'synced' });
  });
});

describe('deriveFreshness', () => {
  test('is stale exactly when age exceeds the threshold', () => {
    assertProperty(
      'stale threshold',
      fc.property(
        fc.integer({ min: 0, max: 100_000 }),
        fc.integer({ min: 1, max: 100_000 }),
        (age, staleAfterMs) => {
          const freshness = deriveFreshness(
            { ...present, validatedAtMs: 5_000 },
            5_000 + age,
            staleAfterMs
          );
          expect(freshness.ageMs).toBe(age);
          expect(freshness.status).toBe(age > staleAfterMs ? 'stale' : 'fresh');
        }
      )
    );
  });

  test('a clock behind the validation time reads as zero age, and as-of is carried', () => {
    const freshness = deriveFreshness(
      { ...present, validatedAtMs: 9_000, sourceAsOfMs: 4_000 },
      1_000,
      10
    );
    expect(freshness).toEqual({
      validatedAtMs: 9_000,
      ageMs: 0,
      sourceAsOfMs: 4_000,
      status: 'fresh',
    });
  });
});

describe('deriveQueryState', () => {
  test('unhydrated local storage reads as reading regardless of anything else', () => {
    assertProperty(
      'reading',
      fc.property(arbActivity, fc.boolean(), (activity, online) => {
        expect(
          deriveQueryState(inputs({ hydrated: false, activity, online }))
        ).toEqual({ availability: 'reading' });
      })
    );
  });

  test('sync activity alone never downgrades available data', () => {
    assertProperty(
      'no downgrade',
      fc.property(
        arbActivity,
        fc.boolean(),
        fc.integer({ min: 0, max: 10 }),
        (activity, online, pending) => {
          const state = deriveQueryState(
            inputs({ activity, online, pendingWrites: pending })
          );
          expect(state.availability).toBe('available');
          if (state.availability === 'available') {
            expect(state.value).toBe(7);
            expect(state.pendingWrites).toBe(pending);
          }
        }
      )
    );
  });

  test('an offline device keeps the value and reports offline', () => {
    const state = deriveQueryState(inputs({ online: false }));
    expect(state).toMatchObject({
      availability: 'available',
      value: 7,
      sync: { kind: 'offline' },
    });
  });

  test('legitimate falsy values stay available', () => {
    for (const value of [0, null, [], '']) {
      const state = deriveQueryState<unknown>({
        ...inputs(),
        value: { ok: true, value },
      });
      expect(state).toMatchObject({ availability: 'available', value });
    }
  });
});

describe('deriveQueryState denial and absence', () => {
  test('no stored snapshot or an unreadable value is not downloaded, never zero', () => {
    expect(deriveQueryState(inputs({ snapshot: null }))).toEqual({
      availability: 'not_downloaded',
      sync: { kind: 'synced' },
    });
    expect(deriveQueryState(inputs({ value: { ok: false } }))).toMatchObject({
      availability: 'not_downloaded',
    });
  });

  test('a denial marker wins over any value and any sync state', () => {
    assertProperty(
      'denied',
      fc.property(arbActivity, fc.boolean(), (activity, online) => {
        expect(
          deriveQueryState(
            inputs({
              activity,
              online,
              snapshot: { ...present, state: 'denied' },
            })
          )
        ).toEqual({ availability: 'denied' });
      })
    );
  });
});

describe('deriveQueryState narrowing', () => {
  test('states are exhaustively narrowable on availability', () => {
    const describeState = (state: QueryState<number>): string => {
      switch (state.availability) {
        case 'reading':
          return 'reading';
        case 'not_downloaded':
          return 'not_downloaded';
        case 'denied':
          return 'denied';
        case 'available':
          return `available:${String(state.value)}`;
        default: {
          const unreachable: never = state;
          return unreachable;
        }
      }
    };
    expect(describeState(deriveQueryState(inputs()))).toBe('available:7');
  });
});
