import { describe, expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { DefaultLockIdentityProvider } from '@pkgs/distributed-lock-server-ts/default-lock-identity-provider';
import { DistributedLockImplKv } from '@pkgs/distributed-lock-shared-ts/impl-kv';
import { LockHeldError } from '@pkgs/distributed-lock-shared-ts/interface';
import { asKeyword } from '@pkgs/keyword-shared-ts/keyword';
import { KvImplInMemory } from '@pkgs/kv-root-shared-ts/impl-in-memory';
import { createHarnessAdapters } from '@pkgs/uuid-shared-ts/harness-adapters';

const adapters = createHarnessAdapters({ seed: 1 });

export function runDistributedLockContractTests(
  factory: () =>
    | InstanceType<typeof DistributedLockImplKv>
    | Promise<InstanceType<typeof DistributedLockImplKv>>
): void {
  test('acquire then status shows holder', async () => {
    const lock = await Promise.resolve(factory());
    const h = await lock.acquire('deploy');
    const s = await lock.status();
    expect(s).not.toBeNull();
    expect(present(s, 's').operation).toBe('deploy');
    await h.release();
    expect(await lock.status()).toBeNull();
  });

  test('second acquire throws LockHeldError', async () => {
    const lock = await Promise.resolve(factory());
    const h = await lock.acquire('a');
    await expect(lock.acquire('b')).rejects.toBeInstanceOf(LockHeldError);
    await h.release();
  });

  test('forceUnlock returns prior holder', async () => {
    const lock = await Promise.resolve(factory());
    const h = await lock.acquire('x');
    const prior = await lock.forceUnlock();
    expect(prior).not.toBeNull();
    expect(present(prior, 'prior').operation).toBe('x');
    expect(await lock.status()).toBeNull();
    await h.release();
  });

  test('releaseIfHeldById clears same token after normal release would no-op', async () => {
    const lock = await Promise.resolve(factory());
    const h = await lock.acquire('deploy');
    await h.release();
    expect(await lock.status()).toBeNull();
    await lock.releaseIfHeldById(h.id);
    expect(await lock.status()).toBeNull();
  });

  test('releaseIfHeldById removes row when id still matches', async () => {
    const lock = await Promise.resolve(factory());
    const h = await lock.acquire('deploy');
    const id = h.id;
    await lock.releaseIfHeldById(id);
    expect(await lock.status()).toBeNull();
    await h.release();
  });
}

describe('DistributedLockImplKv + KvImplInMemory (contract)', () => {
  runDistributedLockContractTests(async () => {
    const kv = new KvImplInMemory();
    return new DistributedLockImplKv(kv, {
      key: asKeyword('test/distributed-lock-contract'),
      identity: new DefaultLockIdentityProvider({
        now: adapters.clock.now,
        createId: adapters.createId,
      }),
    });
  });
});
