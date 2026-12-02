import { expect, test } from 'bun:test';
import type { MutationClient } from '@pkgs/sync-engine-client-ts/create-mutation-client';
import { useMutationOutcome } from '@pkgs/sync-engine-client-ts/create-query';
import type { importFile } from '@pkgs/sync-engine-harness-ts/operation-contracts';
import type { BlobRef } from '@pkgs/sync-engine-results-shared-ts/blob-ref';
import { blobField } from '@pkgs/sync-engine-results-shared-ts/blob-ref';
import type { OperationOutcome } from '@pkgs/sync-engine-results-shared-ts/operation-outcome';
import { implementMutation } from '@pkgs/sync-engine-server-ts/implement-mutation';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import type { MutationArgs } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { EngineBlobs } from '@pkgs/sync-engine-snapshots-client-ts/engine-blobs';
import { z } from 'zod';

type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false;
function assertType<_T extends true>(): void {}

assertType<
  Equals<MutationArgs<typeof importFile>, { label: string; file: BlobRef }>
>();

const upload = defineMutation({
  name: 'uploadAvatar',
  execution: 'server',
  args: z.object({
    avatar: z
      .custom<BlobRef>()
      .superRefine(blobField({ maxBytes: 1024, contentTypes: ['image/png'] })),
  }),
  result: z.object({ stored: z.boolean() }),
});

const uploadExecutor = implementMutation(upload, {
  execute: async ({ blobs }, { avatar }) => {
    assertType<Equals<typeof avatar, BlobRef>>();
    const stream = await blobs.open(avatar);
    assertType<Equals<typeof stream, ReadableStream<Uint8Array>>>();
    const bytes = await blobs.bytes(avatar);
    assertType<Equals<typeof bytes, Uint8Array>>();
    return { stored: bytes.byteLength > 0 };
  },
});

async function consumerExample(
  blobs: EngineBlobs,
  mutations: MutationClient,
  source: Blob | Uint8Array | ReadableStream<Uint8Array>
): Promise<void> {
  const ref = await blobs.put(source, { contentType: 'image/png' });
  assertType<Equals<typeof ref, BlobRef>>();
  await mutations.mutate(upload, { avatar: ref });
  const outcome = useMutationOutcome(upload);
  assertType<
    Equals<
      ReturnType<typeof outcome>,
      OperationOutcome<{ stored: boolean }> | null | undefined
    >
  >();
  const current = outcome();
  if (current?.phase === 'queued')
    assertType<
      Equals<
        typeof current.upload,
        | {
            readonly sentBytes: number;
            readonly totalBytes: number;
            readonly interrupted?: true;
          }
        | undefined
      >
    >();
}

test('blob arguments are inferred as BlobRef and executors read them through the context', () => {
  expect(upload.execution).toBe('server');
  expect(uploadExecutor.contract).toBe(upload);
  expect(typeof consumerExample).toBe('function');
});
