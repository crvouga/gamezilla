import { expect, test } from 'bun:test';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import { generateCoach } from '@pkgs/tts-elevenlabs-server-ts/generate-coach';
import { coachScript } from '@pkgs/tts-root-shared-ts/coach-script';
import { DEFAULT_TTS_VOICE } from '@pkgs/tts-root-shared-ts/tts-voice';

test('a cold build writes each clip, a warm build needs no key, and repair only generates the missing clip', async () => {
  const store = new ObjectStoreImplInMemory();
  const lines = new Set<string>();
  const run = () =>
    generateCoach(
      store,
      () => 'fixture',
      async (url, init) => {
        expect(String(url)).toContain(DEFAULT_TTS_VOICE.voiceId);
        lines.add(String(init?.body));
        return new Response(new Uint8Array([255, 251, 144, 0]), {
          headers: { 'Content-Type': 'audio/mpeg' },
        });
      }
    );
  const count = Object.values(coachScript).flat().length;
  expect((await run()).generated).toBe(count);
  expect(lines.size).toBe(count);
  const keys = await store.listKeys('tts-audio/elevenlabs/');
  expect(keys.length).toBe(count);
  const unexpected = () => {
    throw new Error('Cache hit should not need credentials or HTTP');
  };
  expect((await generateCoach(store, unexpected, unexpected)).generated).toBe(
    0
  );
  for (const key of keys.slice(0, 1)) await store.delete(key);
  expect((await run()).generated).toBe(1);
});

test('a failed generation is never cached', async () => {
  const store = new ObjectStoreImplInMemory();
  await expect(
    generateCoach(
      store,
      () => 'fixture',
      async () => new Response(null, { status: 429 })
    )
  ).rejects.toThrow('429');
  expect(await store.listKeys()).toEqual([]);
});
