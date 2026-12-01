import { describe, expect, test } from 'bun:test';
import type { ResultQueryRunner } from '@pkgs/sync-engine-results-shared-ts/result-runner';
import {
  assertRunnersMatchContracts,
  resultRunnerRegistry,
} from '@pkgs/sync-engine-results-shared-ts/result-runner';
import {
  prewarmSpecs,
  sessionQuery,
} from '@pkgs/sync-engine-results-shared-ts/session-queries';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';
import { queryRegistry } from '@pkgs/sync-engine-shared-ts/queries-registry';
import {
  computedAsOf,
  DEFAULT_RESULT_BYTES,
  DEFAULT_RESULT_STALE_AFTER_MS,
  isComputedResult,
} from '@pkgs/sync-engine-shared-ts/result-query';
import { MAX_RESULT_BYTES } from '@pkgs/sync-engine-shared-ts/v2';
import { idParams, numberSchema } from './schema-fixture';

const total = defineQuery({ name: 'total', result: numberSchema });

function runnerFor<P, R>(
  contract: ResultQueryRunner<P, R>['contract']
): ResultQueryRunner<unknown, unknown> {
  return {
    contract,
    run: async () => 0,
  } as unknown as ResultQueryRunner<unknown, unknown>;
}

describe('defineQuery result contracts', () => {
  test('defaults describe a server-authoritative opportunistic snapshot', () => {
    expect(total.storage).toBe('result');
    expect(total.authority).toBe('server');
    expect(total.version).toBe(1);
    expect(total.retention).toBe('opportunistic');
    expect(total.staleAfterMs).toBe(DEFAULT_RESULT_STALE_AFTER_MS);
    expect(total.maxBytes).toBe(DEFAULT_RESULT_BYTES);
    expect(total.sources).toEqual([]);
  });

  test('sources are normalized to a sorted copy', () => {
    const def = defineQuery({
      name: 'sourced',
      result: numberSchema,
      sources: ['b', 'a'],
    });
    expect(def.sources).toEqual(['a', 'b']);
  });

  test('invalid limits are refused at definition time', () => {
    const result = numberSchema;
    expect(() => defineQuery({ name: 'x', result, version: 0 })).toThrow();
    expect(() => defineQuery({ name: 'x', result, version: 1.5 })).toThrow();
    expect(() => defineQuery({ name: 'x', result, maxBytes: 0 })).toThrow();
    expect(() =>
      defineQuery({ name: 'x', result, maxBytes: MAX_RESULT_BYTES + 1 })
    ).toThrow();
    expect(() => defineQuery({ name: 'x', result, staleAfterMs: 0 })).toThrow();
    expect(() =>
      defineQuery({ name: 'x', result, staleAfterMs: Number.NaN })
    ).toThrow();
  });

  test('entity definitions keep their storage kind and readable queries keep read', () => {
    const entity = defineQuery({
      name: 'rows',
      async run() {
        return { rows: [] };
      },
    });
    expect(entity.storage).toBe('entities');
    expect(entity.authority).toBe('server');
  });
});

describe('queryRegistry', () => {
  test('accepts result contracts without a row limit and rejects duplicates', () => {
    const registry = queryRegistry([total]);
    expect(registry['total']).toBe(total);
    expect(() => queryRegistry([total, total])).toThrow();
  });
});

describe('assertRunnersMatchContracts', () => {
  test('passes when every result contract has exactly its runner', () => {
    const registry = queryRegistry([total]);
    expect(() =>
      assertRunnersMatchContracts(
        registry,
        resultRunnerRegistry([runnerFor(total)])
      )
    ).not.toThrow();
  });

  test('refuses a missing runner, an orphan runner and a runner for another contract', () => {
    const registry = queryRegistry([total]);
    expect(() => assertRunnersMatchContracts(registry, {})).toThrow();
    const other = defineQuery({ name: 'other', result: numberSchema });
    expect(() =>
      assertRunnersMatchContracts(
        registry,
        resultRunnerRegistry([runnerFor(total), runnerFor(other)])
      )
    ).toThrow();
    const sameName = defineQuery({ name: 'total', result: numberSchema });
    expect(() =>
      assertRunnersMatchContracts(
        registry,
        resultRunnerRegistry([runnerFor(sameName)])
      )
    ).toThrow();
  });

  test('a duplicate runner name is refused', () => {
    expect(() =>
      resultRunnerRegistry([runnerFor(total), runnerFor(total)])
    ).toThrow();
  });
});

describe('session and prewarm specs', () => {
  test('sessionQuery carries name, params and version', () => {
    const scoped = defineQuery({
      name: 'scoped',
      version: 3,
      params: idParams,
      result: numberSchema,
    });
    expect(sessionQuery(scoped, { id: 'a' })).toEqual({
      name: 'scoped',
      params: { id: 'a' },
      version: 3,
    });
  });

  test('a period query cannot be held for the session', () => {
    const periodic = defineQuery({
      name: 'periodic',
      result: numberSchema,
      period: () => ({ key: 'k', endsAtMs: 1 }),
    });
    expect(() => sessionQuery(periodic, {})).toThrow();
  });

  test('prewarm specs skip null and entity queries', () => {
    const warm = defineQuery({
      name: 'warm',
      params: idParams,
      result: numberSchema,
      prewarm: ({ actorId }) => ({ id: actorId }),
    });
    const skipped = defineQuery({
      name: 'skipped',
      result: numberSchema,
      prewarm: () => null,
    });
    const registry = queryRegistry([warm, skipped, total]);
    expect(prewarmSpecs(registry, { actorId: 'alice' })).toEqual([
      { name: 'warm', params: { id: 'alice' }, version: 1 },
    ]);
  });
});

describe('computed results', () => {
  test('computedAsOf is recognised and plain values are not', () => {
    const computed = computedAsOf({ n: 1 }, 5);
    expect(isComputedResult(computed)).toBe(true);
    expect(isComputedResult({ n: 1 })).toBe(false);
    expect(isComputedResult(3)).toBe(false);
    expect(isComputedResult(null)).toBe(false);
  });
});
