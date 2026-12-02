// @io-wall-ok network
import { expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { createLeaderTransport } from '@pkgs/sql-client-sqlite-web-client-ts/db-host-leader';

type LockGrant = (lock: Lock) => Promise<void> | undefined;

// Replaces navigator.locks and BroadcastChannel for one test and records every
// lock request, so the test can grant a request after the page has unloaded.
function stubLocksAndChannels() {
  const previousNavigator = Object.getOwnPropertyDescriptor(
    globalThis,
    'navigator'
  );
  const previousChannel = globalThis.BroadcastChannel;
  const requests: LockGrant[] = [];
  const locks = {
    request: (_name: string, _options: unknown, callback: LockGrant) => {
      requests.push(callback);
      return Promise.resolve();
    },
  };
  class Channel {
    onmessage: unknown = null;
    postMessage = () => undefined;
    close = () => undefined;
  }
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { locks },
  });
  Reflect.set(globalThis, 'BroadcastChannel', Channel);
  return {
    requests,
    restore: () => {
      Reflect.set(globalThis, 'BroadcastChannel', previousChannel);
      if (previousNavigator === undefined)
        Reflect.deleteProperty(globalThis, 'navigator');
      else Object.defineProperty(globalThis, 'navigator', previousNavigator);
    },
  };
}

// regression: sqlite-leader-lock-arrives-after-page-unload
test('a Web Lock granted after unload cannot create a leader or retain the lock', async () => {
  const stub = stubLocksAndChannels();
  let created = 0;
  let released = false;
  const time = createHarnessClock();
  const transport = createLeaderTransport({
    dbName: 'app',
    tabId: 'old-page',
    timers: time.timers,
    createOwnerRuntime: () => {
      created += 1;
      throw new Error('A departed page tried to open another owner');
    },
  });
  try {
    const pending = transport.connect().catch(() => undefined);
    transport.leaveOnUnload();
    const grant = stub.requests.at(-1);
    if (grant === undefined)
      throw new Error('The page did not request ownership');
    const lifetime = grant({ name: 'db-owner:app', mode: 'exclusive' });
    void Promise.resolve(lifetime).then(() => {
      released = true;
    });
    await pending;
    expect(created).toBe(0);
    expect(released).toBe(true);
    expect(transport.isOwner()).toBe(false);
    const again = transport.connect().then(
      () => null,
      (error) => error
    );
    expect(stub.requests.length).toBe(1);
    expect(await again).toBeInstanceOf(Error);
  } finally {
    transport.leaveOnUnload();
    stub.restore();
  }
});
