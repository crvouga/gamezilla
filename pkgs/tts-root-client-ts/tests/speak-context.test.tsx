import { expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { HttpClientProvider } from '@pkgs/http-client-client-ts/solid';
import { ObjectStoreProvider } from '@pkgs/object-store-root-client-ts/solid';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import { AudioPlaybackProvider } from '@pkgs/sounds-client-ts/solid';
import { createInMemoryAudioPlaybackPort } from '@pkgs/sounds-shared-ts/in-memory-audio-playback-port';
import type { SpeakArgs } from '@pkgs/tts-root-client-ts/solid';
import { createSpeak, TtsProvider } from '@pkgs/tts-root-client-ts/solid';
import { ttsCacheKey } from '@pkgs/tts-root-shared-ts/tts-cache-key';
import {
  DEFAULT_TTS_VOICE,
  ttsProviderIdForVoice,
} from '@pkgs/tts-root-shared-ts/tts-voice';
import { render } from '@solidjs/testing-library';
import { type Accessor, createSignal } from 'solid-js';

async function drain(): Promise<void> {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

function Coach(props: { readonly args: Accessor<SpeakArgs> }) {
  createSpeak(props.args);
  return null;
}

function mountCoach(
  args: Accessor<SpeakArgs>,
  store: ObjectStoreImplInMemory,
  audio: ReturnType<typeof createInMemoryAudioPlaybackPort>
) {
  return render(() => (
    <HttpClientProvider
      value={{
        fetch: async () => {
          throw new Error('cache must satisfy speech');
        },
      }}
    >
      <ObjectStoreProvider value={store}>
        <AudioPlaybackProvider value={audio}>
          <TtsProvider apiUrl="https://example.test">
            <Coach args={args} />
          </TtsProvider>
        </AudioPlaybackProvider>
      </ObjectStoreProvider>
    </HttpClientProvider>
  ));
}

function firstPlayerIsPlaying(
  audio: ReturnType<typeof createInMemoryAudioPlaybackPort>
): boolean {
  const player = present(audio.players()[0], 'audio.players()[0]');
  return audio.getStatus(player).playing;
}

// regression: tts-identical-input-cancels-speech
test('an unchanged observation keeps its pending speech, while a new context cancels it', async () => {
  const store = new ObjectStoreImplInMemory();
  const audio = createInMemoryAudioPlaybackPort();
  const voice = DEFAULT_TTS_VOICE;
  const text = 'Find the solution.';
  const key = await ttsCacheKey({
    providerId: ttsProviderIdForVoice(voice),
    voice,
    text,
    format: 'mp3',
  });
  await store.put(key, new Uint8Array([1]), 'audio/mpeg');
  const pending = Promise.withResolvers<string>();
  const started = Promise.withResolvers<void>();
  store.getUri = () => {
    started.resolve();
    return pending.promise;
  };
  const [args, setArgs] = createSignal({
    text,
    contextKey: 'puzzle-a',
    enabled: true,
  });
  const mounted = mountCoach(args, store, audio);
  await started.promise;
  setArgs({ text, contextKey: 'puzzle-a', enabled: true });
  pending.resolve('first.mp3');
  await drain();
  expect(audio.players()).toHaveLength(1);
  expect(firstPlayerIsPlaying(audio)).toBe(true);
  const next = Promise.withResolvers<string>();
  const nextStarted = Promise.withResolvers<void>();
  store.getUri = () => {
    nextStarted.resolve();
    return next.promise;
  };
  setArgs({ text, contextKey: 'puzzle-b', enabled: true });
  await nextStarted.promise;
  expect(firstPlayerIsPlaying(audio)).toBe(false);
  setArgs({ text, contextKey: 'puzzle-b', enabled: false });
  next.resolve('stale.mp3');
  await drain();
  expect(firstPlayerIsPlaying(audio)).toBe(false);
  mounted.unmount();
});
