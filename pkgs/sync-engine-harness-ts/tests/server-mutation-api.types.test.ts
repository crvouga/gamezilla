import { describe, expect, test } from 'bun:test';
import type { MutationClient } from '@pkgs/sync-engine-client-ts/create-mutation-client';
import {
  createQuery,
  useMutationOutcome,
} from '@pkgs/sync-engine-client-ts/create-query';
import { setNote } from '@pkgs/sync-engine-harness-ts/mutations';
import {
  changePlan,
  type startCheckout,
  subscriptionSummary,
} from '@pkgs/sync-engine-harness-ts/operation-contracts';
import type { OperationOutcome } from '@pkgs/sync-engine-results-shared-ts/operation-outcome';
import { implementMutation } from '@pkgs/sync-engine-server-ts/implement-mutation';
import { implementQuery } from '@pkgs/sync-engine-server-ts/implement-query';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';
import type {
  MutationArgs,
  MutationResult,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { QueryState } from '@pkgs/sync-engine-snapshots-client-ts/query-state';
import { z } from 'zod';

type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false;
function assertType<_T extends true>(): void {}

assertType<Equals<MutationArgs<typeof changePlan>, { planId: string }>>();
assertType<
  Equals<MutationResult<typeof changePlan>, { planId: string; version: number }>
>();
assertType<
  Equals<MutationResult<typeof startCheckout>, { sessionId: string }>
>();
assertType<Equals<typeof changePlan.execution, 'server'>>();
assertType<Equals<typeof changePlan.name, 'changePlan'>>();

function consumerExamples(client: MutationClient): void {
  const summary = createQuery(subscriptionSummary, () => ({}));
  assertType<
    Equals<
      ReturnType<typeof summary>,
      QueryState<{ planId: string; version: number }>
    >
  >();
  const outcome = useMutationOutcome(changePlan);
  assertType<
    Equals<
      ReturnType<typeof outcome>,
      OperationOutcome<{ planId: string; version: number }> | null | undefined
    >
  >();
  const current = outcome();
  if (current?.phase === 'succeeded')
    assertType<Equals<typeof current.result.version, number>>();
  if (current?.phase === 'needs_action')
    assertType<Equals<typeof current.action.url, string>>();
  if (current?.phase === 'rejected')
    assertType<Equals<typeof current.code, string>>();
  void client.mutate(changePlan, { planId: 'pro' });
  // @ts-expect-error planId must be a string
  void client.mutate(changePlan, { planId: 1 });
  // @ts-expect-error a replicated mutation has no observable operation outcome
  useMutationOutcome(setNote);
  useMutationOutcome(changePlan, () => ({ mutationId: 'm' }));
}

function invalidShapesAreRefused(): void {
  const args = z.object({ id: z.string() });
  const result = z.object({ ok: z.boolean() });
  defineMutation({ name: 'ok', execution: 'server', args, result });
  defineMutation({
    name: 'withAction',
    execution: 'server',
    args,
    result,
    action: { kind: 'open_url', lifetimeMs: 1000 },
  });
  defineMutation({ name: 'plain', args, async run() {} });
  defineMutation({
    name: 'bad1',
    // @ts-expect-error a server-only mutation never runs locally
    execution: 'server',
    args,
    result,
    async run() {},
  });
  // @ts-expect-error a server-only mutation declares its result
  defineMutation({ name: 'bad2', execution: 'server', args });
  defineMutation({
    name: 'bad3',
    // @ts-expect-error pending UX belongs to replicated mutations
    execution: 'server',
    args,
    result,
    pendingUx: 'pending',
  });
  // @ts-expect-error a replicated mutation has no result schema
  defineMutation({ name: 'bad4', args, result, async run() {} });
  expect(consumerExamples).toBeDefined();
}

function implementationsAreChecked(): void {
  implementMutation(changePlan, {
    execute: async () => ({ planId: 'pro', version: 1 }),
  });
  implementMutation(changePlan, {
    // @ts-expect-error the result must satisfy the contract result
    execute: async () => ({ planId: 'pro' }),
  });
  implementMutation(changePlan, {
    // @ts-expect-error arguments are inferred from the contract
    execute: async (_ctx, args: { other: string }) => ({
      planId: args.other,
      version: 1,
    }),
  });
  implementQuery(subscriptionSummary, {
    compose: async () => ({ planId: 'pro', version: 1 }),
  });
  implementQuery(subscriptionSummary, {
    // @ts-expect-error the value must satisfy the result schema
    compose: async () => ({ planId: 1 }),
  });
  implementQuery(subscriptionSummary, {
    run: async () => ({ planId: 'pro', version: 1 }),
    // @ts-expect-error a runner is snapshot or composed, never both
    compose: async () => ({ planId: 'pro', version: 1 }),
  });
  const total = defineQuery({ name: 'noop', result: z.number() });
  expect(total.name).toBe('noop');
}

describe('server-only mutation contracts cannot combine incompatible modes', () => {
  test(
    'the invalid shapes do not type-check and the valid ones define',
    invalidShapesAreRefused
  );

  test(
    'implementations are checked against their contract',
    implementationsAreChecked
  );
});
