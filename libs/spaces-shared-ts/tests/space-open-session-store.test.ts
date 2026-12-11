import { describe, expect, it } from 'bun:test';
import { SpaceOpenSessionStore } from '@libs/spaces-shared-ts/space-open-session-store';
import { createHarnessAdapters } from '@pkgs/uuid-shared-ts/harness-adapters';

const adapters = createHarnessAdapters({ seed: 1 });

describe('space-open-session-store', async () => {
  it('reuses the same clientId for a space until the session is cleared', async () => {
    const store = new SpaceOpenSessionStore(adapters.createId);
    const a = await store.getOrCreate('space-1', 'install-a');
    const b = await store.getOrCreate('space-1', 'install-a');
    expect(a).toBe(b);
    expect(store.read('space-1', 'install-a')).toBe(a);

    await store.clear('space-1', 'install-a');
    expect(store.read('space-1', 'install-a')).toBeNull();
    const c = await store.getOrCreate('space-1', 'install-a');
    expect(c).not.toBe(a);
  });

  it('keeps distinct clientIds per space', async () => {
    const store = new SpaceOpenSessionStore(adapters.createId);
    const a = await store.getOrCreate('space-a', 'install-a');
    const b = await store.getOrCreate('space-b', 'install-a');
    expect(a).not.toBe(b);
  });

  it('isolates clientIds across install ids (product-harness multi-actor)', async () => {
    const store = new SpaceOpenSessionStore(adapters.createId);
    const alice = await store.getOrCreate('space-1', 'alice-device');
    const bob = await store.getOrCreate('space-1', 'bob-device');
    expect(alice).not.toBe(bob);
  });
});
