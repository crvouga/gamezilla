import { expect, test } from 'bun:test';
import {
  type SourceUploadOutcome,
  settledSourceUpload,
} from '@libs/game-puzzle-client-ts/settled-source-upload';

type Saved = { id: string; filename: string; chunks: number };

function engineShowing(frames: readonly (SourceUploadOutcome | null)[]) {
  let index = 0;
  const listeners = new Set<() => void>();
  const cancelled: string[] = [];
  return {
    advance: () => {
      index += 1;
      for (const listener of listeners) listener();
    },
    cancelled,
    engine: {
      openOperation: () => ({
        getSnapshot: () => frames[Math.min(index, frames.length - 1)],
        subscribe: (listener: () => void) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      }),
      cancelUnacceptedMutation: async (mutationId: string) => {
        cancelled.push(mutationId);
        return 'cancelled' as const;
      },
    } as never,
    subscribers: () => listeners.size,
  };
}

function watching(signal = new AbortController().signal) {
  const seen: string[] = [];
  return {
    seen,
    watch: {
      signal,
      onOutcome: (outcome: SourceUploadOutcome) => {
        seen.push(outcome.phase);
      },
    },
  };
}

test('the upload settles when the server reports the saved file and stops watching', async () => {
  const saved: Saved = { id: 'a', filename: 'f.csv', chunks: 2 };
  const view = engineShowing([
    { phase: 'queued', upload: { sentBytes: 1, totalBytes: 2 } },
    { phase: 'accepted', executing: true },
    { phase: 'succeeded', result: saved },
  ]);
  const progress = watching();
  const done = settledSourceUpload(
    view.engine,
    'm1',
    'Lichess file',
    progress.watch
  );
  view.advance();
  view.advance();
  await done;
  expect(view.subscribers()).toBe(0);
  expect(progress.seen).toEqual(['queued', 'accepted', 'succeeded']);
  expect(view.cancelled).toEqual([]);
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
  const done = settledSourceUpload(
    view.engine,
    'm2',
    'Lichess file',
    watching().watch
  );
  view.advance();
  await expect(done).rejects.toThrow('original header');
});

test('an outcome that cannot be established asks the person to check again', async () => {
  const view = engineShowing([
    { phase: 'unresolved', reason: 'unknown_outcome' },
  ]);
  await expect(
    settledSourceUpload(view.engine, 'm3', 'Lichess file', watching().watch)
  ).rejects.toThrow('Check for the saved file again');
});

test('stopping withdraws the request that the server has not accepted and says saving stopped', async () => {
  const view = engineShowing([{ phase: 'queued' }]);
  const stop = new AbortController();
  const done = settledSourceUpload(
    view.engine,
    'm4',
    'Lichess file',
    watching(stop.signal).watch
  );
  stop.abort();
  await expect(done).rejects.toThrow('Saving stopped');
  expect(view.cancelled).toEqual(['m4']);
  expect(view.subscribers()).toBe(0);
});

test('a stop that carries its own reason surfaces that reason', async () => {
  const view = engineShowing([{ phase: 'queued' }]);
  const stop = new AbortController();
  const done = settledSourceUpload(
    view.engine,
    'm5',
    'Lichess file',
    watching(stop.signal).watch
  );
  stop.abort(new Error('without a connection'));
  await expect(done).rejects.toThrow('without a connection');
  expect(view.cancelled).toEqual(['m5']);
});

test('a stop that was already requested withdraws the request at once', async () => {
  const view = engineShowing([{ phase: 'queued' }]);
  const stop = new AbortController();
  stop.abort();
  await expect(
    settledSourceUpload(
      view.engine,
      'm6',
      'Lichess file',
      watching(stop.signal).watch
    )
  ).rejects.toThrow('Saving stopped');
  expect(view.cancelled).toEqual(['m6']);
});

test('an interrupted upload is withdrawn and told to try again', async () => {
  const view = engineShowing([
    {
      phase: 'queued',
      upload: { sentBytes: 0, totalBytes: 2, interrupted: true },
    },
  ]);
  await expect(
    settledSourceUpload(view.engine, 'm7', 'Lichess file', watching().watch)
  ).rejects.toThrow('could not be saved. Check your connection and try again');
  expect(view.cancelled).toEqual(['m7']);
});
