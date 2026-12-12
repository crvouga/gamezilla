import { deferredModule } from '@pkgs/async-root-shared-ts/deferred';
import { useHttpClient } from '@pkgs/http-client-client-ts/solid';
import { useObjectStore } from '@pkgs/object-store-root-client-ts/solid';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import { defineContext } from '@pkgs/solid-context-client-ts/define-context';
import { useAudioPlaybackPort } from '@pkgs/sounds-client-ts/solid';
import type { AudioPlaybackPort } from '@pkgs/sounds-shared-ts/ports';
import { coachRecordings } from '@pkgs/tts-root-shared-ts/coach-script';
import type {
  TtsAudioFormat,
  TtsSynthesizeResponse,
} from '@pkgs/tts-root-shared-ts/tts-types';
import type { Voice } from '@pkgs/tts-root-shared-ts/tts-voice';
import { DEFAULT_TTS_VOICE } from '@pkgs/tts-root-shared-ts/tts-voice';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  type ParentProps,
  untrack,
} from 'solid-js';
import type { playSynthesized } from './play-synthesized';
import type {
  TtsPlayerController,
  TtsPlayerSnapshot,
} from './tts-player-controller';

type FetchFn = (
  input: RequestInfo | URL,
  init?: RequestInit
) => Promise<Response>;

const IDLE_SNAPSHOT: TtsPlayerSnapshot = {
  isPlaying: false,
  currentUrl: null,
  durationMs: null,
};

type TtsRuntime = {
  readonly loadRecording: (args: TtsArgs) => Promise<TtsSynthesizeResponse>;
  readonly player: TtsPlayerController;
  readonly runPlay: typeof playSynthesized;
};

type LazyTtsOptions = {
  readonly apiUrl: string;
  readonly objectStore: ObjectStore;
  readonly fetch: FetchFn;
  readonly audio: AudioPlaybackPort;
  readonly setSnapshot: (snapshot: TtsPlayerSnapshot) => void;
  readonly setCurrentText: (text: string) => void;
};

const TTS_CLIENT = deferredModule(() => import('./tts-client'));
const TTS_PLAYER = deferredModule(() => import('./tts-player-controller'));
const PLAY_SYNTHESIZED = deferredModule(() => import('./play-synthesized'));

async function buildTtsRuntime(options: {
  readonly apiUrl: string;
  readonly objectStore: ObjectStore;
  readonly fetch: FetchFn;
  readonly audio: AudioPlaybackPort;
}): Promise<TtsRuntime> {
  const [clientMod, playerMod, playMod] = await Promise.all([
    TTS_CLIENT.load(),
    TTS_PLAYER.load(),
    PLAY_SYNTHESIZED.load(),
  ]);
  const client = new clientMod.TtsClient({
    apiUrl: options.apiUrl,
    objectStore: options.objectStore,
    fetch: options.fetch,
  });
  return {
    loadRecording: (args) =>
      client.loadRecording({
        text: args.text,
        voice: args.voice,
        format: args.format,
        signal: args.signal,
      }),
    player: playerMod.createTtsPlayerController({ audio: options.audio }),
    runPlay: playMod.playSynthesized,
  };
}

function release(recording: TtsSynthesizeResponse) {
  if (recording.url.startsWith('blob:')) URL.revokeObjectURL(recording.url);
}

function preloadRecordings(
  load: () => Promise<TtsRuntime>,
  signal: AbortSignal,
  recordings: Map<string, TtsSynthesizeResponse>
) {
  const lines = coachRecordings().values();
  async function worker() {
    for (const text of lines) {
      if (signal.aborted) return;
      await load()
        .then((rt) =>
          rt.loadRecording({
            text,
            voice: DEFAULT_TTS_VOICE,
            format: 'mp3',
            signal,
          })
        )
        .then((result) => {
          if (signal.aborted) release(result);
          else recordings.set(text, result);
        })
        .catch(() => undefined);
    }
  }
  for (let index = 0; index < 4; index++) void worker();
}

function createRuntimeLoader(options: LazyTtsOptions) {
  let runtime: TtsRuntime | null = null;
  let pending: Promise<TtsRuntime> | null = null;
  let unsubscribe: (() => void) | null = null;
  let disposed = false;

  const loadRuntime = (): Promise<TtsRuntime> => {
    if (runtime !== null) return Promise.resolve(runtime);
    pending ??= buildTtsRuntime(options).then(
      (built) => {
        if (disposed) {
          pending = null;
          built.player.dispose();
          throw new Error('TtsProvider disposed');
        }
        unsubscribe = built.player.subscribe(() => {
          options.setSnapshot(built.player.getSnapshot());
        });
        options.setSnapshot(built.player.getSnapshot());
        runtime = built;
        return built;
      },
      (error: unknown) => {
        pending = null;
        throw error;
      }
    );
    return pending;
  };

  return {
    load: loadRuntime,
    playing: () => runtime?.player.getSnapshot().isPlaying,
    stop: () => runtime?.player.stop(),
    dispose: () => {
      disposed = true;
      unsubscribe?.();
      runtime?.player.dispose();
      runtime = null;
      pending = null;
    },
  };
}

function createLazyTtsController(options: LazyTtsOptions) {
  const recordings = new Map<string, TtsSynthesizeResponse>();
  let preloadOnly = false;
  let active: AbortSignal | undefined;
  const runtime = createRuntimeLoader(options);
  const loadRuntime = runtime.load;
  return {
    warm: (signal: AbortSignal) => {
      preloadOnly = true;
      preloadRecordings(loadRuntime, signal, recordings);
    },
    loadRecording: (args: TtsArgs): Promise<TtsSynthesizeResponse> =>
      loadRuntime().then((rt) => rt.loadRecording(args)),
    play: async (args: TtsArgs): Promise<void> => {
      const ready = recordings.get(args.text);
      if (preloadOnly && (!ready || runtime.playing())) return;
      active = args.signal;
      const rt = await loadRuntime();
      if (active !== args.signal || args.signal.aborted) return;
      await rt.runPlay(
        args,
        ready ? () => Promise.resolve(ready) : rt.loadRecording,
        async (result) => {
          if (active !== args.signal) return;
          options.setCurrentText(args.text);
          await rt.player.play(result.url);
          await rt.player.settledStart();
        }
      );
    },
    stop: (owner?: AbortSignal): void => {
      if (owner && owner !== active) return;
      active = undefined;
      runtime.stop();
    },
    dispose: (): void => {
      active = undefined;
      runtime.dispose();
      for (const recording of recordings.values()) release(recording);
      recordings.clear();
    },
  };
}

export type TtsArgs = {
  readonly text: string;
  readonly voice: Voice;
  readonly format: TtsAudioFormat;
  readonly signal: AbortSignal;
};

export type TtsCurrent = { readonly text: string; readonly url: string };

export type TtsApi = {
  readonly loadRecording: (args: TtsArgs) => Promise<TtsSynthesizeResponse>;
  readonly play: (args: TtsArgs) => Promise<void>;
  readonly stop: (owner?: AbortSignal) => void;
  readonly isPlaying: Accessor<boolean>;
  readonly current: Accessor<TtsCurrent | null>;
  readonly durationMs: Accessor<number | null>;
};

const TtsContext = defineContext<TtsApi>('Tts');

export type TtsProviderProps = ParentProps<{
  /** Origin of the API Worker, e.g. `https://api.example.com`. */
  readonly apiUrl: string;
  /** Preload every cue and skip playback if the recording is not ready. */
  readonly preloadCoach?: boolean;
  /** Optional transport for static recordings. */
  readonly fetch?: FetchFn;
}>;

/**
 * Mounts the TTS context. Wrap once near the app root; children use
 * {@link useTts}. Voice and format are per-call so each component owns its
 * own `Voice` choice.
 */
export function TtsProvider(props: TtsProviderProps): JSX.Element {
  const objectStore = useObjectStore();
  const http = useHttpClient();
  const audio = useAudioPlaybackPort();
  const [snapshot, setSnapshot] =
    createSignal<TtsPlayerSnapshot>(IDLE_SNAPSHOT);
  const [currentText, setCurrentText] = createSignal<string | null>(null);
  const controller = untrack(() =>
    createLazyTtsController({
      apiUrl: props.apiUrl,
      objectStore,
      fetch: props.fetch ?? http.fetch.bind(http),
      audio,
      setSnapshot,
      setCurrentText,
    })
  );
  const preload = new AbortController();
  if (untrack(() => props.preloadCoach)) controller.warm(preload.signal);
  onCleanup(() => {
    preload.abort();
    controller.dispose();
  });

  const current = createMemo<TtsCurrent | null>(() => {
    const url = snapshot().currentUrl;
    const text = currentText();
    return url !== null && text !== null ? { text, url } : null;
  });
  const api: TtsApi = {
    loadRecording: controller.loadRecording,
    play: controller.play,
    stop: controller.stop,
    isPlaying: () => snapshot().isPlaying,
    current,
    durationMs: () => snapshot().durationMs,
  };

  return (
    <TtsContext.Provider value={api}>{props.children}</TtsContext.Provider>
  );
}

export function useTts(): TtsApi {
  return TtsContext.use();
}

export type SpeakArgs = {
  readonly text: string;
  readonly contextKey?: string | undefined;
  readonly voice?: Voice;
  readonly format?: TtsAudioFormat;
  readonly enabled?: boolean;
};

export type SpeakResult = {
  readonly isLoading: Accessor<boolean>;
  readonly isSpeaking: Accessor<boolean>;
  readonly durationMs: Accessor<number | null>;
};

export function createSpeak(args: Accessor<SpeakArgs>): SpeakResult {
  const tts = useTts();
  const text = createMemo(() => args().text);
  const enabled = createMemo(() => args().enabled ?? true);
  const contextKey = createMemo(() => args().contextKey ?? '');
  const [isLoading, setIsLoading] = createSignal(false);
  const [durationMs, setDurationMs] = createSignal<number | null>(null);
  let lastSpoken: string | null = null;

  createEffect(
    () => [text(), enabled(), contextKey()] as const,
    ([value, speaks, key]) => {
      if (!speaks || value.trim().length === 0) {
        lastSpoken = null;
        setIsLoading(false);
        setDurationMs(null);
        return;
      }
      const utteranceKey = `${key}\u0000${value}`;
      if (lastSpoken === utteranceKey) return;
      lastSpoken = utteranceKey;
      setIsLoading(true);
      setDurationMs(null);
      const controller = new AbortController();
      const spoken = untrack(args);
      void tts
        .play({
          text: value,
          voice: spoken.voice ?? DEFAULT_TTS_VOICE,
          format: spoken.format ?? 'mp3',
          signal: controller.signal,
        })
        .then(() => {
          if (controller.signal.aborted || tts.isPlaying()) return;
          setIsLoading(false);
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          setIsLoading(false);
        });
      return () => {
        controller.abort();
        tts.stop(controller.signal);
      };
    }
  );

  const isSpeaking = createMemo(
    () => tts.current()?.text === text() && tts.isPlaying()
  );

  createEffect(
    () =>
      isSpeaking() && isLoading() ? { durationMs: tts.durationMs() } : null,
    (leadingEdge) => {
      if (leadingEdge === null) return;
      setIsLoading(false);
      setDurationMs(leadingEdge.durationMs);
    }
  );

  return { isLoading, isSpeaking, durationMs };
}
