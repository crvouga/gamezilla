import { afterEach, expect, spyOn, test } from 'bun:test';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import {
  TTS_AUDIO_INDEX_KEY,
  TtsAudioCache,
} from '@pkgs/tts-root-client-ts/tts-audio-cache';
import {
  TTS_LIVE_OBJECT_URLS,
  TtsClient,
} from '@pkgs/tts-root-client-ts/tts-client';
import { Voices } from '@pkgs/tts-root-shared-ts/tts-voice';

class CountingStore extends ObjectStoreImplInMemory {
  listings = 0;

  override listKeys(prefix?: string): Promise<readonly string[]> {
    this.listings += 1;
    return super.listKeys(prefix);
  }
}

const LIMITS = { maxEntries: 3, maxBytes: 1000 };

function bytes(size: number): Uint8Array {
  return new Uint8Array(size);
}

async function stored(store: ObjectStoreImplInMemory) {
  return (await store.listKeys()).filter((key) => key !== TTS_AUDIO_INDEX_KEY);
}

test('the least recently used audio is evicted past the entry bound', async () => {
  const store = new ObjectStoreImplInMemory();
  const cache = new TtsAudioCache(store, LIMITS);
  for (const key of ['a', 'b', 'c']) await cache.write(key, bytes(1), 'x');
  expect(await cache.contains('a')).toBe(true);
  await cache.write('d', bytes(1), 'x');
  await cache.settled();
  expect(cache.keys()).toEqual(['c', 'a', 'd']);
  expect((await stored(store)).sort()).toEqual(['a', 'c', 'd']);
});

test('audio is evicted past the byte bound, keeping the newest', async () => {
  const store = new ObjectStoreImplInMemory();
  const cache = new TtsAudioCache(store, LIMITS);
  await cache.write('a', bytes(600), 'x');
  await cache.write('b', bytes(600), 'x');
  await cache.write('huge', bytes(5000), 'x');
  await cache.settled();
  expect(cache.keys()).toEqual(['huge']);
  expect(await stored(store)).toEqual(['huge']);
});

test('lookups and writes never list the store after the one background sweep', async () => {
  const store = new CountingStore();
  const cache = new TtsAudioCache(store, LIMITS);
  for (let round = 0; round < 20; round++) {
    await cache.write(`k${round}`, bytes(1), 'x');
    await cache.contains(`k${round}`);
    await cache.contains('missing');
  }
  await cache.settled();
  expect(store.listings).toBe(1);
});

test('a reopened cache restores order and sizes from its index', async () => {
  const store = new ObjectStoreImplInMemory();
  const first = new TtsAudioCache(store, LIMITS);
  for (const key of ['a', 'b', 'c']) await first.write(key, bytes(1), 'x');
  await first.contains('a');
  await first.settled();
  const reopened = new TtsAudioCache(store, LIMITS);
  await reopened.write('d', bytes(1), 'x');
  await reopened.settled();
  expect(reopened.keys()).toEqual(['c', 'a', 'd']);
});

test('audio the index does not name is removed; without an index it is adopted', async () => {
  const store = new ObjectStoreImplInMemory();
  await store.put('orphan', bytes(1), 'x');
  const adopting = new TtsAudioCache(store, LIMITS);
  await adopting.contains('nothing');
  await adopting.settled();
  expect(adopting.keys()).toContain('orphan');
  await store.put('stray', bytes(1), 'x');
  const sweeping = new TtsAudioCache(store, LIMITS);
  await sweeping.contains('nothing');
  await sweeping.settled();
  expect(await stored(store)).toEqual(['orphan']);
});

const realRevoke = URL.revokeObjectURL;
afterEach(() => {
  URL.revokeObjectURL = realRevoke;
});

test('the client revokes object URLs it no longer needs, and all on dispose', async () => {
  const revoked: string[] = [];
  spyOn(URL, 'revokeObjectURL').mockImplementation((url: string) => {
    revoked.push(url);
  });
  const client = new TtsClient({
    apiUrl: 'https://api.test',
    objectStore: new ObjectStoreImplInMemory(),
    fetch: async () =>
      new Response(new ArrayBuffer(4), {
        headers: { 'Content-Type': 'audio/mpeg' },
      }),
  });
  const request = { text: 'hi', voice: Voices.David, format: 'mp3' as const };
  const urls: string[] = [];
  for (let play = 0; play < TTS_LIVE_OBJECT_URLS + 2; play++)
    urls.push((await client.loadRecording(request)).url);
  expect(revoked).toEqual(urls.slice(0, 2));
  client.dispose();
  expect(revoked.sort()).toEqual(urls.toSorted());
});

test('restart keeps complete recordings written ahead of an interrupted index', async () => {
  const store = new ObjectStoreImplInMemory();
  const cue = 'a'.repeat(32);
  await store.put(cue, bytes(6), 'audio/mpeg');
  for (const index of ['[]', '[broken']) {
    await store.put(
      TTS_AUDIO_INDEX_KEY,
      new TextEncoder().encode(index),
      'application/json'
    );
    const cache = new TtsAudioCache(store, LIMITS);
    await cache.contains('missing');
    await cache.settled();
    expect(await cache.contains(cue)).toBe(true);
    await cache.settled();
  }
});

test('the cache rejects a recording truncated since the previous run', async () => {
  const store = new ObjectStoreImplInMemory();
  const first = new TtsAudioCache(store, LIMITS);
  await first.write('cue', bytes(32), 'audio/mpeg');
  await first.settled();
  await store.put('cue', bytes(4), 'audio/mpeg');
  const reopened = new TtsAudioCache(store, LIMITS);
  expect(await reopened.contains('cue')).toBe(false);
  expect(await reopened.contains('cue')).toBe(false);
  await reopened.settled();
});
