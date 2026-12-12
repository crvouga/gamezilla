import { expect, test } from 'bun:test';
import { BugReportStorage } from '@pkgs/feedback-client-ts/storage';
import type { DebugEvent } from '@pkgs/feedback-shared-ts/types';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';

class CountingStore extends ObjectStoreImplInMemory {
  writes = 0;

  override put(key: string, bytes: Uint8Array, contentType: string) {
    this.writes += 1;
    return super.put(key, bytes, contentType);
  }
}

test('a burst of trouble writes the trail at most twice and keeps the newest events', async () => {
  const store = new CountingStore();
  const storage = new BugReportStorage(store, () => 'id');
  const events: DebugEvent[] = [];
  const kept: Promise<void>[] = [];
  for (let index = 0; index < 50; index++) {
    events.push({ at: String(index), kind: 'trouble', text: `error ${index}` });
    kept.push(storage.keepTrail(() => [...events]));
  }
  await Promise.all(kept);
  expect(store.writes).toBeLessThanOrEqual(2);
  const trail = await new BugReportStorage(store, () => 'id').loadTrail();
  expect(trail.at(-1)?.text).toBe('error 49');
});
