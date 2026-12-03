import { useHttpClient } from '@pkgs/http-client-client-ts/solid';
import { useObjectStore } from '@pkgs/object-store-root-client-ts/solid';
import { defineContext } from '@pkgs/solid-context-client-ts/define-context';
import { createSubscriptionSignal } from '@pkgs/solid-context-client-ts/subscription-signal';
import { useAudioPlaybackPort } from '@pkgs/sounds-client-ts/solid';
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
import { playSynthesized } from './play-synthesized';
import { TtsClient } from './tts-client';
import type { TtsPlayerSnapshot } from './tts-player-controller';
import { createTtsPlayerController } from './tts-player-controller';

type FetchFn = (
  input: RequestInfo | URL,
  init?: RequestInit
) => Promise<Response>;

export type TtsArgs = {
  readonly text: string;
  readonly voice: Voice;
  readonly format: TtsAudioFormat;
  readonly signal: AbortSignal;
};

export type TtsCurrent = { readonly text: string; readonly url: string };

export type TtsApi = {
  readonly synthesize: (args: TtsArgs) => Promise<TtsSynthesizeResponse>;
  readonly prefetch: (args: TtsArgs) => Promise<TtsSynthesizeResponse>;
  readonly play: (args: TtsArgs) => Promise<void>;
  readonly stop: () => void;
  readonly isPlaying: Accessor<boolean>;
  readonly current: Accessor<TtsCurrent | null>;
  readonly durationMs: Accessor<number | null>;
};

const TtsContext = defineContext<TtsApi>('Tts');

export type TtsProviderProps = ParentProps<{
  /** Origin of the API Worker, e.g. `https://api.example.com`. */
  readonly apiUrl: string;
  /** Optional fetch override (for adding `Authorization` headers, etc.). */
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
  const client = untrack(
    () =>
      new TtsClient({
        apiUrl: props.apiUrl,
        objectStore,
        fetch: props.fetch ?? http.fetch.bind(http),
      })
  );
  const player = createTtsPlayerController({ audio });
  onCleanup(() => player.dispose());
  const snapshot = createSubscriptionSignal<TtsPlayerSnapshot>(player);
  const [currentText, setCurrentText] = createSignal<string | null>(null);

  const synthesize = (args: TtsArgs) =>
    client.synthesize({
      text: args.text,
      voice: args.voice,
      format: args.format,
      signal: args.signal,
    });

  const current = createMemo<TtsCurrent | null>(() => {
    const url = snapshot().currentUrl;
    const text = currentText();
    return url !== null && text !== null ? { text, url } : null;
  });
  const api: TtsApi = {
    synthesize,
    prefetch: synthesize,
    play: (args) =>
      playSynthesized(args, synthesize, async (result) => {
        setCurrentText(args.text);
        await player.play(result.url);
      }),
    stop: player.stop,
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
        .catch(() => {
          if (controller.signal.aborted) return;
          setIsLoading(false);
        });
      return () => {
        controller.abort();
        tts.stop();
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
