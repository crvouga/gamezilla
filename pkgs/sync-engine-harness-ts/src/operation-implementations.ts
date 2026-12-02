import { sha256BytesHex } from '@pkgs/sync-engine-results-shared-ts/blob-bytes';
import {
  mutationExecutorRegistry,
  requireAction,
} from '@pkgs/sync-engine-results-shared-ts/mutation-executor';
import { resultRunnerRegistry } from '@pkgs/sync-engine-results-shared-ts/result-runner';
import { implementMutation } from '@pkgs/sync-engine-server-ts/implement-mutation';
import { implementQuery } from '@pkgs/sync-engine-server-ts/implement-query';
import {
  continueOperation,
  rejectOperation,
  retryOperation,
} from '@pkgs/sync-engine-server-ts/operation-errors';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { z } from 'zod';
import type { FakeProvider } from './fake-provider';
import { ProviderError } from './fake-provider';
import {
  changePlan,
  importFile,
  PROVIDER_SOURCE,
  provisionWorkspace,
  scanFile,
  startCheckout,
  subscriptionSummary,
} from './operation-contracts';

const scanCheckpoint = z.object({
  offset: z.number().int(),
  lines: z.number().int(),
});

const CHECKOUT_IDEMPOTENCY_WINDOW_MS = 60 * 60 * 1000;

export type ProviderPolicy = {
  readonly suspended: Set<string>;
  failImports: number;
  slicesPerAttempt: number | null;
  crashAtSlice: number | null;
  overreadBytes: number;
  readonly sliceRuns: number[];
  readonly imported: { readonly label: string; readonly bytes: number }[];
};

const summarySchema = z.object({ planId: z.string(), version: z.number() });

function mapProviderError(error: unknown): never {
  if (error instanceof ProviderError) {
    const { failure } = error;
    if (failure.kind === 'rejected')
      throw rejectOperation(failure.code, 'The provider refused the request.');
    if (failure.kind === 'rate_limited')
      throw retryOperation(
        'rate_limited',
        failure.retryAfterMs,
        'Rate limited.'
      );
    if (failure.kind === 'unavailable')
      throw retryOperation(
        'provider_unavailable',
        null,
        'Provider unavailable.'
      );
  }
  throw error;
}

function accountOf(env: { readonly accountId: string | null }): string {
  if (env.accountId === null)
    throw new MutationError('requires_account', 'An account is required.');
  return env.accountId;
}

function changePlanExecutor(provider: FakeProvider, policy: ProviderPolicy) {
  return implementMutation(changePlan, {
    async authorize({ env }) {
      if (policy.suspended.has(accountOf(env)))
        throw new MutationError('account_suspended', 'Account suspended.');
    },
    execute: ({ env, operation }, { planId }) =>
      operation.step('change', {
        run: (key) =>
          provider
            .changePlan(accountOf(env), planId, key)
            .catch(mapProviderError),
        result: summarySchema,
        reconcile: async (key) => {
          const found = await provider.findEffect(key);
          return found === null
            ? { found: false }
            : { found: true, value: summarySchema.parse(found) };
        },
      }),
  });
}

function startCheckoutExecutor(provider: FakeProvider) {
  return implementMutation(startCheckout, {
    execute: async ({ env, operation }, { planId }) => {
      const session = await operation.step('session', {
        run: (key) =>
          provider
            .startCheckout(accountOf(env), planId, key)
            .catch(mapProviderError),
        result: z.object({ sessionId: z.string(), url: z.string() }),
        idempotencyWindowMs: CHECKOUT_IDEMPOTENCY_WINDOW_MS,
      });
      return requireAction(
        { sessionId: session.sessionId },
        { url: session.url }
      );
    },
  });
}

function provisionExecutor(provider: FakeProvider) {
  return implementMutation(provisionWorkspace, {
    execute: async ({ env, operation }) => {
      const customer = await operation.step('customer', {
        run: (key) =>
          provider.createCustomer(accountOf(env), key).catch(mapProviderError),
        result: z.object({ customerId: z.string() }),
      });
      const subscription = await operation.step('subscription', {
        run: (key) =>
          provider
            .createSubscription(customer.customerId, key)
            .catch(mapProviderError),
        result: z.object({ subscriptionId: z.string() }),
      });
      return {
        customerId: customer.customerId,
        subscriptionId: subscription.subscriptionId,
      };
    },
  });
}

function importExecutor(policy: ProviderPolicy) {
  return implementMutation(importFile, {
    execute: async ({ blobs }, { label, file }) => {
      if (policy.failImports > 0) {
        policy.failImports -= 1;
        throw retryOperation('provider_unavailable', 1_000, 'Import failed.');
      }
      const bytes = await blobs.bytes(file);
      policy.imported.push({ label, bytes: bytes.byteLength });
      return { bytes: bytes.byteLength, sha256: sha256BytesHex(bytes) };
    },
  });
}

function scanExecutor(policy: ProviderPolicy) {
  return implementMutation(scanFile, {
    execute: async ({ blobs, operation }, { file, sliceBytes }) => {
      let checkpoint = { offset: 0, lines: 0 };
      let ran = 0;
      const maxSlices = Math.ceil(file.size / Math.max(1, sliceBytes));
      for (
        let slice = 0;
        slice < maxSlices && checkpoint.offset < file.size;
        slice += 1
      ) {
        if (policy.slicesPerAttempt !== null && ran >= policy.slicesPerAttempt)
          throw continueOperation('More of the file remains.');
        const from = checkpoint;
        checkpoint = await operation.step(`slice:${String(slice)}`, {
          result: scanCheckpoint,
          reconcile: async () => ({ found: false }),
          run: async () => {
            ran += 1;
            policy.sliceRuns.push(slice);
            if (policy.crashAtSlice === slice) {
              policy.crashAtSlice = null;
              throw new Error('worker crashed');
            }
            const length = Math.min(sliceBytes, file.size - from.offset);
            const bytes = await blobs.bytes(file, {
              offset: from.offset,
              length: length + policy.overreadBytes,
            });
            const lines = bytes.reduce(
              (total, byte) => (byte === 10 ? total + 1 : total),
              from.lines
            );
            return { offset: from.offset + length, lines };
          },
        });
      }
      return { bytes: file.size, lines: checkpoint.lines };
    },
  });
}

function summaryRunner(provider: FakeProvider, externalMaxAgeMs: number) {
  return implementQuery(subscriptionSummary, {
    async compose({ env, external }) {
      const read = await external.read(
        {
          key: `${PROVIDER_SOURCE}:${env.actorId}`,
          result: subscriptionSummary.result,
          maxAgeMs: externalMaxAgeMs,
          maxStaleMs: 7 * 24 * 60 * 60 * 1000,
        },
        () => provider.readSummary(env.actorId)
      );
      return read.value;
    },
  });
}

export function operationImplementations(
  provider: FakeProvider,
  policy: ProviderPolicy,
  externalMaxAgeMs = 30_000
) {
  return {
    executors: mutationExecutorRegistry([
      changePlanExecutor(provider, policy),
      startCheckoutExecutor(provider),
      provisionExecutor(provider),
      importExecutor(policy),
      scanExecutor(policy),
    ]),
    runners: resultRunnerRegistry([summaryRunner(provider, externalMaxAgeMs)]),
  };
}
