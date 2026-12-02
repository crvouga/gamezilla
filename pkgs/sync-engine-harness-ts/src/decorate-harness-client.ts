import type { HarnessClient, HarnessSubscription } from './client';
import type { HarnessHttpClient } from './http-bridge';

export type HarnessPollablePromise<T> = Promise<T> & {
  readonly __harnessPoll: () => Promise<boolean>;
};

type OutcomeStatus = 'confirmed' | 'rejected';

function hasPoll<T>(promise: Promise<T>): promise is HarnessPollablePromise<T> {
  return (
    '__harnessPoll' in promise && typeof promise.__harnessPoll === 'function'
  );
}

function attachPoll<T>(
  promise: Promise<T>,
  poll: () => Promise<boolean>
): HarnessPollablePromise<T> {
  Object.defineProperty(promise, '__harnessPoll', {
    value: poll,
    enumerable: false,
  });
  if (!hasPoll(promise)) {
    throw new Error('harness: outcome promise did not accept its poll');
  }
  return promise;
}

function createOutcomePromise(
  engine: HarnessClient['engine'],
  mutationId: string
): HarnessPollablePromise<OutcomeStatus> {
  let settled = false;
  const { promise, resolve } = Promise.withResolvers<OutcomeStatus>();

  const settle = (status: OutcomeStatus) => {
    if (settled) return;
    settled = true;
    resolve(status);
  };

  const poll = async (): Promise<boolean> => {
    if (settled) return true;
    const status = await engine.mutationOutcome(mutationId);
    if (status === 'pending') return false;
    settle(status);
    return true;
  };

  const pollable = attachPoll(promise, poll);

  void engine.mutationOutcome(mutationId).then((status) => {
    if (status !== 'pending') settle(status);
  });

  return pollable;
}

type ClientCore = Omit<
  HarnessClient,
  | 'online'
  | 'foreground'
  | 'connect'
  | 'disconnect'
  | 'clearLocalData'
  | 'subscribe'
  | 'outcome'
  | 'rejections'
  | 'connection'
  | 'lastError'
  | 'hasSynced'
  | 'getSyncEngine'
  | 'nudge'
  | 'postMutations'
>;

async function abortHttpThen(
  handle: ClientCore,
  op: () => Promise<void>
): Promise<void> {
  handle.http.abortPending();
  await op();
}

export function decorateHarnessClient(handle: ClientCore): HarnessClient {
  const subscribe = (
    name: string,
    params: Readonly<Record<string, unknown>>
  ): HarnessSubscription => {
    const sub = handle.engine.subscribeQuery(name, params);
    return {
      ready: sub.waitForFirstSync(),
      [Symbol.dispose]() {
        sub.unsubscribe();
      },
    };
  };

  return {
    ...handle,
    online: (v) => {
      handle.lifecycle.setOnline(v);
    },
    foreground: (v) => {
      handle.lifecycle.setForeground(v);
    },
    connect: () => handle.engine.connect(),
    disconnect: () => abortHttpThen(handle, () => handle.engine.disconnect()),
    clearLocalData: (reason) =>
      abortHttpThen(handle, () =>
        handle.engine.clearLocalData({
          reason: reason === 'revoked' ? 'revoked' : 'cache',
        })
      ),
    subscribe,
    outcome: (mutationId) => createOutcomePromise(handle.engine, mutationId),
    rejections: () => handle.engine.listRejections(),
    connection: () => handle.engine.status.getSnapshot().connection,
    lastError: () => handle.engine.status.getSnapshot().lastError,
    hasSynced: () => handle.engine.status.getSnapshot().hasSynced,
    getSyncEngine: () => handle.engine,
    nudge: async () => {
      handle.engine.wakeUploads();
      await handle.engine.refreshQueries();
    },
    postMutations: (rows: Parameters<HarnessHttpClient['postMutations']>[0]) =>
      handle.http.postMutations(rows),
  };
}
