import { expect, test } from 'bun:test';
import type { OperationWire } from '@pkgs/sync-engine-results-shared-ts/operation-outcome';
import {
  operationWireSchema,
  outcomeFromWire,
  validateSync,
} from '@pkgs/sync-engine-results-shared-ts/operation-outcome';
import type { StandardSchemaV1 } from '@standard-schema/spec';

const NOW = 1_000_000;

const planSchema: StandardSchemaV1<unknown, { readonly planId: string }> = {
  '~standard': {
    version: 1,
    vendor: 'test',
    validate(value) {
      const planId =
        typeof value === 'object' && value !== null && 'planId' in value
          ? value.planId
          : undefined;
      return typeof planId === 'string'
        ? { value: { planId } }
        : { issues: [{ message: 'planId required' }] };
    },
  },
};

function wire(patch: Partial<OperationWire>): OperationWire {
  return {
    status: 'accepted',
    attempts: 0,
    retryAtMs: null,
    reason: null,
    result: null,
    action: null,
    code: null,
    message: null,
    acceptedAtMs: NOW,
    completedAtMs: null,
    ...patch,
  };
}

test('every server status maps to exactly one client phase', () => {
  expect(
    outcomeFromWire(wire({ status: 'accepted' }), planSchema, NOW)
  ).toEqual({
    phase: 'accepted',
    executing: false,
  });
  expect(outcomeFromWire(wire({ status: 'running' }), planSchema, NOW)).toEqual(
    {
      phase: 'accepted',
      executing: true,
    }
  );
  expect(
    outcomeFromWire(
      wire({
        status: 'retrying',
        reason: 'rate_limited',
        attempts: 2,
        retryAtMs: NOW + 5,
      }),
      planSchema,
      NOW
    )
  ).toEqual({
    phase: 'retrying',
    reason: 'rate_limited',
    attempts: 2,
    retryAtMs: NOW + 5,
  });
  expect(
    outcomeFromWire(
      wire({ status: 'succeeded', result: { planId: 'pro' } }),
      planSchema,
      NOW
    )
  ).toEqual({ phase: 'succeeded', result: { planId: 'pro' } });
  expect(
    outcomeFromWire(
      wire({ status: 'rejected', code: 'card_declined', message: 'Declined' }),
      planSchema,
      NOW
    )
  ).toEqual({ phase: 'rejected', code: 'card_declined', message: 'Declined' });
  expect(
    outcomeFromWire(
      wire({ status: 'unresolved', reason: 'unknown_outcome' }),
      planSchema,
      NOW
    )
  ).toEqual({ phase: 'unresolved', reason: 'unknown_outcome' });
});

test('a capability is usable only before its expiry and never after', () => {
  const action = {
    kind: 'open_url' as const,
    url: 'https://pay.example/x',
    expiresAtMs: NOW + 10,
  };
  const live = wire({
    status: 'needs_action',
    result: { planId: 'pro' },
    action,
  });
  expect(outcomeFromWire(live, planSchema, NOW + 9)).toEqual({
    phase: 'needs_action',
    result: { planId: 'pro' },
    action,
  });
  expect(outcomeFromWire(live, planSchema, NOW + 10)).toEqual({
    phase: 'expired',
    result: { planId: 'pro' },
  });
  const scrubbed = wire({
    status: 'needs_action',
    result: { planId: 'pro' },
    action: null,
  });
  expect(outcomeFromWire(scrubbed, planSchema, NOW).phase).toBe('expired');
});

test('a device outside the capability audience sees a completed operation, not an expired one', () => {
  const other = wire({
    status: 'needs_action',
    result: { planId: 'pro' },
    action: null,
    reason: 'audience',
  });
  expect(outcomeFromWire(other, planSchema, NOW)).toEqual({
    phase: 'succeeded',
    result: { planId: 'pro' },
  });
});

test('a stored result that no longer satisfies the contract is surfaced, never trusted', () => {
  expect(
    outcomeFromWire(
      wire({ status: 'succeeded', result: { planId: 7 } }),
      planSchema,
      NOW
    )
  ).toEqual({ phase: 'unresolved', reason: 'invalid_result' });
});

test('the wire schema rejects malformed payloads at the trust boundary', () => {
  expect(validateSync(operationWireSchema, wire({})).ok).toBe(true);
  expect(validateSync(operationWireSchema, { status: 'bogus' }).ok).toBe(false);
  expect(validateSync(operationWireSchema, null).ok).toBe(false);
  expect(
    validateSync(operationWireSchema, { ...wire({}), action: { kind: 'x' } }).ok
  ).toBe(false);
});
