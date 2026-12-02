import { describe, expect, test } from 'bun:test';
import type { MutationClient } from '@pkgs/sync-engine-client-ts/create-mutation-client';
import {
  createQuery,
  useMutationOutcome,
} from '@pkgs/sync-engine-client-ts/create-query';
import type { setNote } from '@pkgs/sync-engine-harness-ts/mutations';
import {
  changePlan,
  type startCheckout,
  subscriptionSummary,
} from '@pkgs/sync-engine-harness-ts/operation-contracts';
import type { ExecuteCtx } from '@pkgs/sync-engine-results-shared-ts/mutation-executor';
import type { OperationOutcome } from '@pkgs/sync-engine-results-shared-ts/operation-outcome';
import type { MutationImplementation } from '@pkgs/sync-engine-server-ts/implement-mutation';
import { implementMutation } from '@pkgs/sync-engine-server-ts/implement-mutation';
import type { ComposedImplementation } from '@pkgs/sync-engine-server-ts/implement-query';
import { implementQuery } from '@pkgs/sync-engine-server-ts/implement-query';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';
import type {
  AnyServerMutation,
  MutationArgs,
  MutationResult,
  ServerMutationInput,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { QueryState } from '@pkgs/sync-engine-snapshots-client-ts/query-state';
import { z } from 'zod';

type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false;
type Refuses<Target, Candidate> = [Candidate] extends [Target] ? false : true;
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
  assertType<Refuses<MutationArgs<typeof changePlan>, { planId: number }>>();
  assertType<Refuses<AnyServerMutation, typeof setNote>>();
  useMutationOutcome(changePlan, () => ({ mutationId: 'm' }));
}

function invalidShapesAreRefused(): void {
  const args = z.object({ id: z.string() });
  const result = z.object({ ok: z.boolean() });
  type Input = ServerMutationInput<string, { id: string }, { ok: boolean }>;
  defineMutation({ name: 'ok', execution: 'server', args, result });
  defineMutation({
    name: 'withAction',
    execution: 'server',
    args,
    result,
    action: { kind: 'open_url', lifetimeMs: 1000 },
  });
  defineMutation({ name: 'plain', args, async run() {} });
  type Server = { name: 'x'; execution: 'server'; args: typeof args };
  assertType<
    Refuses<Input, Server & { result: typeof result; run: () => Promise<void> }>
  >();
  assertType<Refuses<Input, Server>>();
  assertType<
    Refuses<Input, Server & { result: typeof result; pendingUx: 'pending' }>
  >();
  expect(consumerExamples).toBeDefined();
}

function implementationsAreChecked(): void {
  type Contract = MutationImplementation<
    { planId: string },
    { planId: string; version: number }
  >;
  implementMutation(changePlan, {
    execute: async () => ({ planId: 'pro', version: 1 }),
  });
  assertType<
    Refuses<Contract, { execute: () => Promise<{ planId: string }> }>
  >();
  assertType<
    Refuses<
      Contract,
      {
        execute: (
          ctx: ExecuteCtx,
          args: { other: string }
        ) => Promise<{ planId: string; version: number }>;
      }
    >
  >();
  type Composed = ComposedImplementation<
    Record<string, never>,
    { planId: string; version: number }
  >;
  implementQuery(subscriptionSummary, {
    compose: async () => ({ planId: 'pro', version: 1 }),
  });
  assertType<
    Refuses<Composed, { compose: () => Promise<{ planId: number }> }>
  >();
  assertType<
    Refuses<
      Composed,
      {
        run: () => Promise<{ planId: string; version: number }>;
        compose: () => Promise<{ planId: string; version: number }>;
      }
    >
  >();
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
