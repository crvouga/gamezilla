import { expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { HttpClientProvider } from '@pkgs/http-client-client-ts/solid';
import { ObjectStoreProvider } from '@pkgs/object-store-root-client-ts/solid';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import { ObjectStorePrefix } from '@pkgs/object-store-root-shared-ts/prefixes';
import { AudioPlaybackProvider } from '@pkgs/sounds-client-ts/solid';
import { createInMemoryAudioPlaybackPort } from '@pkgs/sounds-shared-ts/in-memory-audio-playback-port';
import type {
  AudioPlaybackPort,
  AudioPlayerHandle,
} from '@pkgs/sounds-shared-ts/ports';
import type { SpeakArgs, SpeakResult } from '@pkgs/tts-root-client-ts/solid';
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
  await store.put(
    `${ObjectStorePrefix.ttsAudio}${key}`,
    new Uint8Array([1]),
    'audio/mpeg'
  );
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

const SPOKEN = 'Find the solution.';

async function cacheSpoken(store: ObjectStoreImplInMemory): Promise<void> {
  const voice = DEFAULT_TTS_VOICE;
  const key = await ttsCacheKey({
    providerId: ttsProviderIdForVoice(voice),
    voice,
    text: SPOKEN,
    format: 'mp3',
  });
  await store.put(
    `${ObjectStorePrefix.ttsAudio}${key}`,
    new Uint8Array([1]),
    'audio/mpeg'
  );
}

function withPlayers(
  inner: AudioPlaybackPort,
  adjust: (player: AudioPlayerHandle) => void
): AudioPlaybackPort {
  return {
    ...inner,
    createPlayer: (...args) => {
      const player = inner.createPlayer(...args);
      adjust(player);
      return player;
    },
  };
}

function mountSpeech(store: ObjectStoreImplInMemory, audio: AudioPlaybackPort) {
  const box: { speech?: SpeakResult } = {};
  function Probe() {
    box.speech = createSpeak(() => ({ text: SPOKEN, enabled: true }));
    return null;
  }
  const mounted = render(() => (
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
            <Probe />
          </TtsProvider>
        </AudioPlaybackProvider>
      </ObjectStoreProvider>
    </HttpClientProvider>
  ));
  return { mounted, speech: () => present(box.speech, 'speech') };
}

// regression: tts-loading-stuck-when-playback-never-starts
test('speech stops loading when the browser refuses to start the audio', async () => {
  const store = new ObjectStoreImplInMemory();
  await cacheSpoken(store);
  const refused = Promise.withResolvers<void>();
  const audio = withPlayers(createInMemoryAudioPlaybackPort(), (player) => {
    player.play = () => {
      refused.resolve();
      throw Object.assign(new Error('blocked'), { name: 'NotAllowedError' });
    };
  });
  const { mounted, speech } = mountSpeech(store, audio);
  await refused.promise;
  await drain();
  expect(speech().isLoading()).toBe(false);
  mounted.unmount();
});

test('speech keeps loading until playback starts, then reports its length', async () => {
  const store = new ObjectStoreImplInMemory();
  await cacheSpoken(store);
  const sought = Promise.withResolvers<void>();
  const seeking = Promise.withResolvers<void>();
  const played = Promise.withResolvers<void>();
  const audio = withPlayers(createInMemoryAudioPlaybackPort(), (player) => {
    const seek = player.seekTo.bind(player);
    const play = player.play.bind(player);
    player.seekTo = async (seconds) => {
      sought.resolve();
      await seeking.promise;
      await seek(seconds);
    };
    player.play = () => {
      play();
      played.resolve();
    };
  });
  const { mounted, speech } = mountSpeech(store, audio);
  await sought.promise;
  await drain();
  expect(speech().isLoading()).toBe(true);
  seeking.resolve();
  await played.promise;
  await drain();
  expect(speech().durationMs()).toBe(1000);
  expect(speech().isLoading()).toBe(false);
  mounted.unmount();
});
