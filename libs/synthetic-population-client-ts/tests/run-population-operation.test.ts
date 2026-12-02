import { describe, expect, test } from 'bun:test';
import {
  POPULATION_OPERATION_WAIT_MS,
  type PopulationOperationDeps,
  PopulationOperationError,
  runPopulationOperation,
} from '@libs/synthetic-population-client-ts/run-population-operation';
import {
  commandAllSyntheticUsers,
  configureSyntheticPopulation,
} from '@libs/synthetic-population-shared-ts/population-operations';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { OperationOutcome } from '@pkgs/sync-engine-results-shared-ts/operation-outcome';
import type { MutateResult } from '@pkgs/sync-engine-shared-ts/mutations-types';

type Outcome = OperationOutcome<unknown> | null;

function world(submitted: MutateResult, first: Outcome) {
  const clock = createHarnessClock();
  let snapshot: Outcome = first;
  const listeners = new Set<() => void>();
  const submittedArgs: unknown[] = [];
  const deps: PopulationOperationDeps = {
    mutate: async (_definition, args) => {
      submittedArgs.push(args);
      return submitted;
    },
    openOperation: () => ({
      getSnapshot: () => snapshot,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    }),
    timers: clock.timers,
  };
  return {
    deps,
    clock,
    submittedArgs,
    settle(outcome: Outcome) {
      snapshot = outcome;
      for (const listener of [...listeners]) listener();
    },
  };
}

const BULK = { command: 'pause-all' } as const;
const REACHED = {
  phase: 'succeeded',
  result: { command: 'pause-all', usersReached: 3, batches: 1 },
} as const;

async function failureOf(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (error instanceof PopulationOperationError) return error.failure;
    throw error;
  }
  throw new Error('expected a failure');
}

describe('an administrative operation is observed until it settles', () => {
  test('resolves with the typed result once the server reports success', async () => {
    const w = world({ ok: true, mutationId: 'm1' }, { phase: 'queued' });
    const done = runPopulationOperation(w.deps, commandAllSyntheticUsers, BULK);
    await Promise.resolve();
    w.settle({ phase: 'accepted', executing: true });
    w.settle(REACHED);
    expect(await done).toEqual(REACHED.result);
    expect(w.submittedArgs).toEqual([BULK]);
  });
});

describe('an operation still in flight keeps being observed', () => {
  test('retrying keeps waiting rather than settling', async () => {
    const w = world(
      { ok: true, mutationId: 'm1' },
      { phase: 'retrying', reason: 'reconciling', attempts: 1, retryAtMs: null }
    );
    const done = runPopulationOperation(w.deps, commandAllSyntheticUsers, BULK);
    await Promise.resolve();
    w.settle(REACHED);
    expect(await done).toEqual(REACHED.result);
  });

  test('work still running at the deadline says so instead of claiming an outcome', async () => {
    const w = world(
      { ok: true, mutationId: 'm1' },
      { phase: 'accepted', executing: true }
    );
    const done = failureOf(
      runPopulationOperation(w.deps, commandAllSyntheticUsers, BULK)
    );
    await Promise.resolve();
    w.clock.clock.advance(POPULATION_OPERATION_WAIT_MS);
    expect(await done).toBe('pending');
  });

  test('an outcome already on the device resolves at once', async () => {
    const w = world({ ok: true, mutationId: 'm1' }, REACHED);
    expect(
      await runPopulationOperation(w.deps, commandAllSyntheticUsers, BULK)
    ).toEqual(REACHED.result);
  });

  test.each([
    ['configuration_changed', 'conflict'],
    ['synthetic_user_not_found', 'not_found'],
    ['not_granted', 'refused'],
  ] as const)('a refusal %s is reported as %s', async (code, failure) => {
    const w = world(
      { ok: true, mutationId: 'm1' },
      { phase: 'rejected', code, message: 'no' }
    );
    expect(
      await failureOf(
        runPopulationOperation(w.deps, configureSyntheticPopulation, {})
      )
    ).toBe(failure);
  });

  test('an outcome the server could not establish is never reported as done', async () => {
    const w = world(
      { ok: true, mutationId: 'm1' },
      { phase: 'unresolved', reason: 'unknown_outcome' }
    );
    expect(
      await failureOf(
        runPopulationOperation(w.deps, commandAllSyntheticUsers, BULK)
      )
    ).toBe('unresolved');
  });
});

describe('an operation that cannot settle is reported by cause', () => {
  test('an offline refusal is reported as offline, any other as refused', async () => {
    const offline = world(
      {
        ok: false,
        failures: [{ rule: 'online', code: 'OFFLINE', message: 'offline' }],
      },
      null
    );
    expect(
      await failureOf(
        runPopulationOperation(offline.deps, commandAllSyntheticUsers, BULK)
      )
    ).toBe('offline');
    const invalid = world(
      {
        ok: false,
        failures: [{ rule: 'args', code: 'INVALID_ARGS', message: 'bad' }],
      },
      null
    );
    expect(
      await failureOf(
        runPopulationOperation(invalid.deps, commandAllSyntheticUsers, BULK)
      )
    ).toBe('refused');
  });
});
