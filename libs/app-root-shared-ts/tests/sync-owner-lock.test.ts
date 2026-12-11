import { afterEach, describe, expect, test } from 'bun:test';
import { createInMemorySyncLeasePort } from '@libs/app-root-shared-ts/sync-lease-port';
import {
  releaseLeaseOnceHidden,
  tryAcquireSyncOwnerLease,
} from '@libs/app-root-shared-ts/sync-owner-lock';

type Lock = (callback: (lock: unknown) => unknown) => Promise<unknown>;

const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

function withLocks(request: Lock | undefined): void {
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      locks:
        request === undefined
          ? undefined
          : { request: (_name: string, _o: unknown, cb: never) => request(cb) },
    },
  });
}

afterEach(() => {
  if (original === undefined) {
    Reflect.deleteProperty(globalThis, 'navigator');
  } else {
    Object.defineProperty(globalThis, 'navigator', original);
  }
});

test('identity claims require actual exclusivity when locks are unavailable or fail', async () => {
  withLocks(undefined);
  expect((await tryAcquireSyncOwnerLease('identity', true)).isOwner).toBe(
    false
  );
  withLocks(() => Promise.reject(new Error('blocked')));
  expect((await tryAcquireSyncOwnerLease('identity', true)).isOwner).toBe(
    false
  );
  withLocks(() => {
    throw new Error('blocked');
  });
  expect((await tryAcquireSyncOwnerLease('identity', true)).isOwner).toBe(
    false
  );
});

describe('the sync owner lease', () => {
  test('a host without Web Locks owns alone', async () => {
    withLocks(undefined);
    expect((await tryAcquireSyncOwnerLease('db')).isOwner).toBe(true);
  });

  test('the first tab owns and releasing frees the lock', async () => {
    let held: Promise<unknown> | undefined;
    withLocks((callback) => {
      held = Promise.resolve(callback({}));
      return held;
    });
    const lease = await tryAcquireSyncOwnerLease('db');
    expect(lease.isOwner).toBe(true);
    lease.release();
    lease.release();
    await held;
  });

  test('a tab that finds the lock taken follows', async () => {
    withLocks(async (callback) => {
      await callback(null);
    });
    const lease = await tryAcquireSyncOwnerLease('db');
    expect(lease.isOwner).toBe(false);
    lease.release();
  });

  // regression: sync-owner-lock-request-rejected
  test('a browser that rejects the lock request still boots, owning alone', async () => {
    withLocks(() =>
      Promise.reject(
        new DOMException('The document is sandboxed', 'SecurityError')
      )
    );
    expect((await tryAcquireSyncOwnerLease('db')).isOwner).toBe(true);
  });

  // regression: sync-owner-lock-request-rejected
  test('a browser whose lock request throws still boots, owning alone', async () => {
    withLocks(() => {
      throw new TypeError('locks.request is not a function');
    });
    expect((await tryAcquireSyncOwnerLease('db')).isOwner).toBe(true);
  });

  test('in-memory SyncLeasePort grants exclusive ownership per dbName until released', async () => {
    const port = createInMemorySyncLeasePort();
    const first = await port.acquire('app-db');
    const second = await port.acquire('app-db');
    const otherDb = await port.acquire('other-db');
    expect(first.isOwner).toBe(true);
    expect(second.isOwner).toBe(false);
    expect(otherDb.isOwner).toBe(true);
    first.release();
    first.release();
    const third = await port.acquire('app-db');
    expect(third.isOwner).toBe(true);
    third.release();
    otherDb.release();
  });
});

function hideablePage(extra: object = {}) {
  const listeners = new Set<() => void>();
  const initial: { visibilityState: DocumentVisibilityState } = {
    visibilityState: 'visible',
  };
  const page = {
    ...initial,
    ...extra,
    addEventListener: (_type: string, listener: () => void) => {
      listeners.add(listener);
    },
  };
  return {
    page,
    hide: () => {
      page.visibilityState = 'hidden';
      for (const listener of listeners) listener();
    },
  };
}

describe('a page that can be suspended while hidden', () => {
  function releasesOnHide(extra: object): number {
    let released = 0;
    const { page, hide } = hideablePage(extra);
    releaseLeaseOnceHidden(page, {
      isOwner: true,
      release: () => {
        released += 1;
      },
    });
    hide();
    return released;
  }

  test('gives up the sync lease when hidden', () => {
    expect(releasesOnHide({})).toBe(1);
  });

  test('keeps the sync lease where the browser reports freezing', () => {
    expect(releasesOnHide({ onfreeze: null })).toBe(0);
  });
});
