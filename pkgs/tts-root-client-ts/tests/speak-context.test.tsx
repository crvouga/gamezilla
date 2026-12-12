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
import { coachScript } from '@pkgs/tts-root-shared-ts/coach-script';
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

test('preloading never starts playback and early cues cannot arrive late', async () => {
  const audio = createInMemoryAudioPlaybackPort();
  const store = new ObjectStoreImplInMemory();
  const pending = Promise.withResolvers<void>();
  const firstBatch = Promise.withResolvers<void>();
  const loaded = Promise.withResolvers<void>();
  const count = Object.values(coachScript).flat().length;
  let requests = 0;
  let cached = 0;
  const put = store.put.bind(store);
  store.put = async (key, bytes, type) => {
    await put(key, bytes, type);
    if (type === 'audio/mpeg' && ++cached === count) loaded.resolve();
  };
  let opened = 0;
  const getUri = store.getUri.bind(store);
  store.getUri = (key) => {
    opened++;
    return getUri(key);
  };
  const [args, setArgs] = createSignal<SpeakArgs>({ text: '', enabled: false });
  const mounted = render(() => (
    <HttpClientProvider
      value={{
        fetch: async () => {
          requests++;
          if (requests === 4) firstBatch.resolve();
          await pending.promise;
          return new Response('audio', {
            headers: { 'Content-Type': 'audio/mpeg' },
          });
        },
      }}
    >
      <ObjectStoreProvider value={store}>
        <AudioPlaybackProvider value={audio}>
          <TtsProvider apiUrl="https://example.test" preloadCoach>
            <Coach args={args} />
          </TtsProvider>
        </AudioPlaybackProvider>
      </ObjectStoreProvider>
    </HttpClientProvider>
  ));
  setArgs({ text: coachScript.start[0], contextKey: 'early' });
  await firstBatch.promise;
  await drain();
  expect(requests).toBe(4);
  pending.resolve();
  await loaded.promise;
  await drain();
  expect(requests).toBe(count);
  expect(opened).toBe(0);
  expect(audio.players()).toHaveLength(0);
  setArgs({ text: coachScript.start[0], contextKey: 'new game' });
  await drain();
  expect(firstPlayerIsPlaying(audio)).toBe(true);
  expect(requests).toBe(count);
  expect(opened).toBe(1);
  mounted.unmount();
});
