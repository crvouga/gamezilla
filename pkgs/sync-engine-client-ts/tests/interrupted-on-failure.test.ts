import { expect, test } from 'bun:test';
import { interruptedOnFailure } from '@pkgs/sync-engine-client-ts/interrupted-on-failure';
import type { MutationUploadRow } from '@pkgs/sync-engine-client-ts/mutation-upload-queue';

const rows = [{ id: 'a' }, { id: 'b' }] as unknown as MutationUploadRow[];

function run(online: boolean, failing: boolean) {
  const marked: string[][] = [];
  const post = interruptedOnFailure(
    async () => {
      if (failing) throw new Error('503');
      return { ok: true, serverTimeMs: 0, ackSeq: 0, verdicts: [] };
    },
    {
      isOnline: () => online,
      markInterrupted: async (ids) => {
        marked.push([...ids]);
      },
    }
  );
  return { marked, result: post(rows) };
}

test('a failed send marks the files of its requests as interrupted and rethrows', async () => {
  const { marked, result } = run(true, true);
  await expect(result).rejects.toThrow('503');
  expect(marked).toEqual([['a', 'b']]);
});

test('a failure while the device is offline marks nothing', async () => {
  const { marked, result } = run(false, true);
  await expect(result).rejects.toThrow('503');
  expect(marked).toEqual([]);
});

test('a send that succeeds marks nothing', async () => {
  const { marked, result } = run(true, false);
  await result;
  expect(marked).toEqual([]);
});
