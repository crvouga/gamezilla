import { expect, test } from 'bun:test';
import { createInMemoryClientPorts } from '@libs/app-root-client-ts/in-memory-client-ports';
import { wallSessionIdentity } from '@libs/app-root-client-ts/wall-session-identity';
import { createInMemorySecureStorage } from '@pkgs/secure-storage-root-shared-ts/impl-memory';
import { createSecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';

test('native identity recovery obeys the secure-storage key contract', async () => {
  const storage = createSecureStorageStore(createInMemorySecureStorage());
  const first = wallSessionIdentity(storage);
  const key = JSON.stringify(['phone-install', 'space-id']);
  const original = await first.acquire(key, () => 'original');
  original.release();
  const reopened = await wallSessionIdentity(storage).acquire(
    key,
    () => 'unexpected-new-id'
  );
  expect(reopened.id).toBe(original.id);
  await reopened.forget();
  reopened.release();
  expect((await first.acquire(key, () => 'replacement')).id).toBe(
    'replacement'
  );
});

test('in-memory client ports preserve identity across app remounts and separate active roots', async () => {
  const env = createInMemoryClientPorts();
  let serial = 0;
  const createId = () => `client-${String(++serial)}`;
  const port = env.sessionIdentity;
  if (port === undefined) throw new Error('missing session identity port');
  const phone = await port.acquire('phone:space', createId);
  const otherRoot = await port.acquire('phone:space', createId);
  const laptop = await port.acquire('laptop:space', createId);
  expect(phone.id).not.toBe(otherRoot.id);
  expect(phone.id).not.toBe(laptop.id);
  phone.release();
  const reopened = await port.acquire('phone:space', createId);
  expect(reopened.id).toBe(phone.id);
  otherRoot.release();
  laptop.release();
  reopened.release();
});
