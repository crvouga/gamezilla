import type { createScopedHttpClient } from './scoped-http-client';

const MAX_DRAIN_ROUNDS = 1_000;

export function runHttpInvocation<T>(
  http: ReturnType<typeof createScopedHttpClient>,
  invoke: (waitUntil: (promise: Promise<unknown>) => void) => Promise<T>
): Promise<T> {
  return http.run(async () => {
    const pending: Promise<unknown>[] = [];
    const waitUntil = (promise: Promise<unknown>) => {
      pending.push(promise);
      void promise.catch(() => undefined);
    };
    try {
      return await invoke(waitUntil);
    } finally {
      await drainPending(pending);
    }
  });
}

async function drainPending(
  pending: readonly Promise<unknown>[]
): Promise<void> {
  let cursor = 0;
  for (let round = 0; round < MAX_DRAIN_ROUNDS; round++) {
    if (cursor >= pending.length) return;
    const batch = pending.slice(cursor);
    cursor = pending.length;
    const results = await Promise.allSettled(batch);
    const failed = results.find((result) => result.status === 'rejected');
    if (failed?.status === 'rejected') throw failed.reason;
  }
  if (cursor < pending.length)
    throw new Error(
      `HTTP invocation kept registering background work after ${MAX_DRAIN_ROUNDS} drain rounds`
    );
}
