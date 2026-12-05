import { describe, expect, test } from 'bun:test';
import { createAsyncRunner } from '@pkgs/async-root-shared-ts/async-runner';

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  let reject: (error: unknown) => void = () => undefined;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function walksIdleRunningSuccess(): Promise<void> {
  const d = deferred<number>();
  const runner = createAsyncRunner(async () => d.promise);
  const seen: string[] = [];
  runner.subscribe(() => seen.push(runner.getSnapshot().status));

  expect(runner.getSnapshot().status).toBe('idle');
  const p = runner.run();
  expect(runner.getSnapshot().status).toBe('running');
  d.resolve(42);
  await expect(p).resolves.toBe(42);
  expect(runner.getSnapshot()).toEqual({
    status: 'success',
    value: 42,
    error: null,
  });
  expect(seen).toEqual(['running', 'success']);
}

async function normalizesThrownValuesAndReportsOnError(): Promise<void> {
  const errors: Error[] = [];
  const runner = createAsyncRunner(
    async () => {
      throw 'boom';
    },
    { onError: (e) => errors.push(e) }
  );
  await expect(runner.run()).rejects.toBeInstanceOf(Error);
  expect(runner.getSnapshot().status).toBe('error');
  expect(errors[0]?.message).toBe('boom');
  runner.clearError();
  expect(runner.getSnapshot().status).toBe('idle');
}

async function cancelAllAbortsSignalAndMarksCancelled(): Promise<void> {
  const runner = createAsyncRunner(
    (ctx) =>
      new Promise<never>((_resolve, reject) => {
        ctx.signal.addEventListener('abort', () =>
          reject(new DOMException('aborted', 'AbortError'))
        );
      })
  );
  const p = runner.run();
  runner.cancelAll('test');
  await expect(p).rejects.toBeDefined();
  expect(runner.getSnapshot().status).toBe('cancelled');
}

async function lateSettlingCancelledRunKeepsDedupForNewerRun(): Promise<void> {
  const ops: ReturnType<typeof deferred<number>>[] = [];
  const runner = createAsyncRunner<number, [string]>(
    async () => {
      const op = deferred<number>();
      ops.push(op);
      return op.promise;
    },
    { getKey: (key) => key }
  );
  const first = runner.run('k');
  runner.cancelAll();
  const second = runner.run('k');
  second.catch(() => undefined);
  ops[0]?.resolve(1);
  await first.catch(() => undefined);
  expect(runner.run('k')).toBe(second);
  expect(ops).toHaveLength(2);
}

describe('createAsyncRunner', () => {
  test('walks idle → running → success', walksIdleRunningSuccess);
  test(
    'normalizes thrown values and reports via onError',
    normalizesThrownValuesAndReportsOnError
  );
  test(
    'cancelAll aborts the signal and marks cancelled',
    cancelAllAbortsSignalAndMarksCancelled
  );
  // regression: stale-inflight-delete
  test(
    'a cancelled run settling late keeps de-dup for the newer run',
    lateSettlingCancelledRunKeepsDedupForNewerRun
  );
});
