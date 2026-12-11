import { describe, expect, test } from 'bun:test';
import {
  runTlc,
  TLC_TIMEOUT_MS,
  type TlcOutcome,
} from '@pkgs/db-schema-root-harness-ts/tla-models';
import { resolveToolchain } from '@pkgs/db-schema-root-harness-ts/toolchain';

const toolchain = resolveToolchain();
const TEST_TIMEOUT_MS = TLC_TIMEOUT_MS + 60_000;

function verdict(outcome: TlcOutcome) {
  if (outcome.kind === 'pass') return { kind: 'pass' };
  if (outcome.kind === 'violation')
    return { kind: 'violation', property: outcome.property };
  return { kind: 'error', output: outcome.output.slice(-4000) };
}

function expectPass(config: string, minimumStates: number): void {
  const outcome = runTlc(toolchain, config);
  expect(verdict(outcome)).toEqual({ kind: 'pass' });
  if (outcome.kind === 'pass')
    expect(outcome.distinct).toBeGreaterThan(minimumStates);
}

function expectViolation(config: string, property: string): void {
  expect(verdict(runTlc(toolchain, config))).toEqual({
    kind: 'violation',
    property,
  });
}

describe('reconciliation protocol (TLA+, exhaustive within the stated bounds)', () => {
  test(
    'Safe: every invariant and action property holds',
    () => expectPass('safe', 1_000_000),
    TEST_TIMEOUT_MS
  );

  test(
    'Liveness: reconcile converges under fairness despite crashes and lock waits',
    () => expectPass('liveness', 100_000),
    TEST_TIMEOUT_MS
  );

  test(
    'UnlockedRead: safety does not depend on the advisory lock',
    () => expectPass('unlocked-read', 100_000),
    TEST_TIMEOUT_MS
  );

  test(
    'mutant: a destructive repair by an older build breaks monotonic schemas',
    () => expectViolation('mutation-destructive', 'ColsMonotone'),
    TEST_TIMEOUT_MS
  );

  test(
    'mutant: deploying before the schema is reconciled breaks deployed-version support',
    () => expectViolation('mutation-unguarded-deploy', 'AllDeployedSupported'),
    TEST_TIMEOUT_MS
  );

  test(
    'mutant: without a lock timeout a waiting schema change stalls application writes without bound',
    () => expectViolation('mutation-no-lock-timeout', 'AppStallBounded'),
    TEST_TIMEOUT_MS
  );
});
