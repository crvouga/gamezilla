import { expect, test } from 'bun:test';
import { settledSourceUpload } from '@libs/game-puzzle-client-ts/settled-source-upload';
import type { OperationOutcome } from '@pkgs/sync-engine-results-shared-ts/operation-outcome';

type Saved = { id: string; filename: string; chunks: number };

function engineShowing(frames: readonly (OperationOutcome<Saved> | null)[]) {
  let index = 0;
  const listeners = new Set<() => void>();
  return {
    advance: () => {
      index += 1;
      for (const listener of listeners) listener();
    },
    engine: {
      openOperation: () => ({
        getSnapshot: () => frames[Math.min(index, frames.length - 1)],
        subscribe: (listener: () => void) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      }),
    } as never,
    subscribers: () => listeners.size,
  };
}

test('the upload settles when the server reports the saved file and stops watching', async () => {
  const saved = { id: 'a', filename: 'f.csv', chunks: 2 };
  const view = engineShowing([
    { phase: 'queued', upload: { sentBytes: 1, totalBytes: 2 } },
    { phase: 'accepted', executing: true },
    { phase: 'succeeded', result: saved },
  ]);
  const done = settledSourceUpload(view.engine, 'm1', 'Lichess file');
  view.advance();
  view.advance();
  await done;
  expect(view.subscribers()).toBe(0);
});

test('a refusal from the server surfaces its own reason', async () => {
  const view = engineShowing([
    { phase: 'queued' },
    {
      phase: 'rejected',
      code: 'PUZZLE_SOURCE_INVALID',
      message: 'Choose a Lichess file CSV with its original header.',
    },
  ]);
  const done = settledSourceUpload(view.engine, 'm2', 'Lichess file');
  view.advance();
  await expect(done).rejects.toThrow('original header');
});

test('an outcome that cannot be established asks the person to check again', async () => {
  const view = engineShowing([
    { phase: 'unresolved', reason: 'unknown_outcome' },
  ]);
  await expect(
    settledSourceUpload(view.engine, 'm3', 'Lichess file')
  ).rejects.toThrow('Check for the saved file again');
});
