import { expect, test } from 'bun:test';
import { withScenarioCleanup } from '@pkgs/gherkin-server-ts/scenario-cleanup';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';

const thrown = fc.oneof(fc.string(), fc.constant(null), fc.constant(undefined));

function aggregateOf(value: unknown): AggregateError {
  if (value instanceof AggregateError) return value;
  throw new Error(`expected an AggregateError, got ${String(value)}`);
}

function failingStep(
  calls: string[],
  name: string,
  failure: unknown
): () => Promise<never> {
  return async () => {
    calls.push(name);
    throw failure;
  };
}

function nestedCleanup(
  calls: string[],
  failures: readonly unknown[]
): () => Promise<never> {
  return () =>
    withScenarioCleanup(
      failingStep(calls, 'dispose', failures[1]),
      failingStep(calls, 'report', failures[2])
    );
}

test('all failing phases survive nested scenario, disposal and report cleanup', async () => {
  await assertProperty(
    'scenario-cleanup-keeps-every-failure',
    fc.asyncProperty(fc.tuple(thrown, thrown, thrown), async (failures) => {
      const calls: string[] = [];
      let caught: unknown;
      try {
        await withScenarioCleanup(
          failingStep(calls, 'scenario', failures[0]),
          nestedCleanup(calls, failures)
        );
      } catch (error) {
        caught = error;
      }
      const outer = aggregateOf(caught);
      expect(outer.errors[0]).toBe(failures[0]);
      const nested = aggregateOf(outer.errors[1]);
      expect(nested.errors).toEqual(failures.slice(1));
      expect(calls).toEqual(['scenario', 'dispose', 'report']);
    })
  );
});
