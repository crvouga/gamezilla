import { expect, test } from 'bun:test';
import { SpaceOpenSessionStore } from '@libs/spaces-shared-ts/space-open-session-store';
import { createSessionIdentityPort } from '@pkgs/uuid-shared-ts/session-identity';

function storage(values = new Map<string, string>()) {
  return {
    values,
    read: async (key: string) => values.get(key) ?? null,
    write: async (key: string, value: string | null) => {
      if (value === null) values.delete(key);
      else values.set(key, value);
    },
  };
}

function browser() {
  const durable = storage();
  const held = new Set<string>();
  let serial = 0;
  const createId = () => `device-${String(++serial)}`;
  const claim = async (key: string) => {
    if (held.has(key)) return { isOwner: false, release: () => {} };
    held.add(key);
    return {
      isOwner: true,
      release: () => {
        held.delete(key);
      },
    };
  };
  const open = (tabStorage = storage()) =>
    new SpaceOpenSessionStore(
      createId,
      createSessionIdentityPort({ storage: durable, tabStorage, claim })
    );
  return { open, durable };
}

test('browser reload and closed-app reopen recover the durable identity', async () => {
  const app = browser();
  const tab = storage();
  const first = app.open(tab);
  const id = await first.getOrCreate('space', 'install');
  first.dispose();
  const reloaded = app.open(tab);
  expect(await reloaded.getOrCreate('space', 'install')).toBe(id);
  reloaded.dispose();
  const reopened = app.open();
  expect(await reopened.getOrCreate('space', 'install')).toBe(id);
  reopened.dispose();
});

test('duplicated sessionStorage and new active tabs cannot share a device identity', async () => {
  const app = browser();
  const tab = storage();
  const first = app.open(tab);
  const firstId = await first.getOrCreate('space', 'install');
  const cloneStorage = storage(new Map(tab.values));
  const clone = app.open(cloneStorage);
  const cloneId = await clone.getOrCreate('space', 'install');
  const other = app.open();
  const otherId = await other.getOrCreate('space', 'install');
  expect(new Set([firstId, cloneId, otherId]).size).toBe(3);
  clone.dispose();
  const reloadedClone = app.open(cloneStorage);
  expect(await reloadedClone.getOrCreate('space', 'install')).toBe(cloneId);
  first.dispose();
  other.dispose();
  reloadedClone.dispose();
});

test('native/harness device storage survives store recreation and separates installs', async () => {
  const durable = storage();
  const port = createSessionIdentityPort({ storage: durable });
  let serial = 0;
  const createId = () => `device-${String(++serial)}`;
  const first = new SpaceOpenSessionStore(createId, port);
  const phone = await first.getOrCreate('space', 'phone-install');
  const laptop = await first.getOrCreate('space', 'laptop-install');
  expect(phone).not.toBe(laptop);
  first.dispose();
  const reopened = new SpaceOpenSessionStore(createId, port);
  expect(await reopened.getOrCreate('space', 'phone-install')).toBe(phone);
  expect(await reopened.getOrCreate('space', 'laptop-install')).toBe(laptop);
  await reopened.clear('space', 'phone-install');
  expect(await reopened.getOrCreate('space', 'phone-install')).not.toBe(phone);
  reopened.dispose();
});

test('concurrent opens recover once; disposing a pending open releases its claim', async () => {
  const app = browser();
  const first = app.open();
  const opening = first.getOrCreate('space', 'install');
  const alsoOpening = first.getOrCreate('space', 'install');
  first.dispose();
  expect(await opening).toBe(await alsoOpening);
  const reopened = app.open();
  expect(await reopened.getOrCreate('space', 'install')).toBe(await opening);
  reopened.dispose();
});

test('unavailable exclusivity or storage fails closed to distinct temporary identities', async () => {
  let serial = 0;
  const createId = () => `id-${String(++serial)}`;
  for (const port of [
    createSessionIdentityPort({
      storage: storage(),
      claim: async () => ({ isOwner: false, release: () => {} }),
    }),
    createSessionIdentityPort({
      storage: {
        read: async () => {
          throw new Error('blocked');
        },
        write: async () => {},
      },
    }),
  ]) {
    const first = new SpaceOpenSessionStore(createId, port);
    const second = new SpaceOpenSessionStore(createId, port);
    expect(await first.getOrCreate('space', 'install')).not.toBe(
      await second.getOrCreate('space', 'install')
    );
    first.dispose();
    second.dispose();
  }
});
