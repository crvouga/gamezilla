import { expect, test } from 'bun:test';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import { TtsClient } from '@pkgs/tts-root-client-ts/tts-client';
import { DEFAULT_TTS_VOICE } from '@pkgs/tts-root-shared-ts/tts-voice';

const request = {
  text: 'Nice find.',
  voice: DEFAULT_TTS_VOICE,
  format: 'mp3',
} as const;
test('downloads once by hash without sending text or requesting synthesis', async () => {
  const calls: string[] = [];
  const client = new TtsClient({
    apiUrl: 'https://example.test/',
    objectStore: new ObjectStoreImplInMemory(),
    fetch: async (url, init) => {
      expect(init?.method ?? 'GET').toBe('GET');
      expect(init?.body).toBeUndefined();
      calls.push(String(url));
      return new Response('mp3', { headers: { 'Content-Type': 'audio/mpeg' } });
    },
  });
  const result = await client.loadRecording(request);
  expect(
    (await client.loadRecording({ ...request, text: ' Nice  find. ' })).cached
  ).toBe(true);
  expect(calls).toEqual([
    `https://example.test/api/tts/audio/${result.hash}.mp3`,
  ]);
});
test('missing recordings stay silent without a generation fallback', async () => {
  let calls = 0;
  const client = new TtsClient({
    apiUrl: '',
    objectStore: new ObjectStoreImplInMemory(),
    fetch: async () => {
      calls++;
      return new Response(null, { status: 404 });
    },
  });
  await expect(client.loadRecording(request)).rejects.toThrow('unavailable');
  expect(calls).toBe(1);
});
