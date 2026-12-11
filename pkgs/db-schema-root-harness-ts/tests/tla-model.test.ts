import { describe, expect, test } from 'bun:test';
import { runTlc } from '@pkgs/db-schema-root-harness-ts/tla-models';
import { resolveToolchain } from '@pkgs/db-schema-root-harness-ts/toolchain';

const toolchain = resolveToolchain();

describe('reconciliation protocol (TLA+, exhaustive within the stated bounds)', () => {
  test('Safe: every invariant and action property holds', () => {
    const outcome = runTlc(toolchain, 'safe');
    expect(outcome.kind).toBe('pass');
    if (outcome.kind === 'pass')
      expect(outcome.distinct).toBeGreaterThan(50_000);
  }, 600_000);

  test('Liveness: reconcile converges under fairness despite crashes and lock waits', () => {
    const outcome = runTlc(toolchain, 'liveness');
    expect(outcome.kind).toBe('pass');
    if (outcome.kind === 'pass')
      expect(outcome.distinct).toBeGreaterThan(50_000);
  }, 600_000);

  test('UnlockedRead: safety does not depend on the advisory lock', () => {
    const outcome = runTlc(toolchain, 'unlocked-read');
    expect(outcome.kind).toBe('pass');
  }, 300_000);

  test('mutant: a destructive repair by an older build breaks monotonic schemas', () => {
    const outcome = runTlc(toolchain, 'mutation-destructive');
    expect(outcome.kind).toBe('violation');
    if (outcome.kind === 'violation')
      expect(outcome.property).toBe('ColsMonotone');
  }, 300_000);

  test('mutant: deploying before the schema is reconciled breaks deployed-version support', () => {
    const outcome = runTlc(toolchain, 'mutation-unguarded-deploy');
    expect(outcome.kind).toBe('violation');
    if (outcome.kind === 'violation')
      expect(outcome.property).toBe('AllDeployedSupported');
  }, 300_000);

  test('mutant: without a lock timeout a waiting schema change stalls application writes without bound', () => {
    const outcome = runTlc(toolchain, 'mutation-no-lock-timeout');
    expect(outcome.kind).toBe('violation');
    if (outcome.kind === 'violation')
      expect(outcome.property).toBe('AppStallBounded');
  }, 300_000);
});
