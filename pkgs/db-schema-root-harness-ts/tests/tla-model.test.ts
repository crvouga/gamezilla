import { describe, expect, test } from 'bun:test';
import { runTlc } from '@pkgs/db-schema-root-harness-ts/tla-models';
import { resolveToolchain } from '@pkgs/db-schema-root-harness-ts/toolchain';

const toolchain = resolveToolchain();

describe('reconciliation protocol (TLA+, exhaustive within the stated bounds)', () => {
  test('Safe: every invariant, action property and the liveness property hold', () => {
    const outcome = runTlc(toolchain, 'safe');
    expect(outcome.kind).toBe('pass');
    if (outcome.kind === 'pass')
      expect(outcome.distinct).toBeGreaterThan(50_000);
  }, 300_000);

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
});
