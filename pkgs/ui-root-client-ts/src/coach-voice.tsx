import {
  useClock,
  useOptionalVisibilityPort,
} from '@pkgs/clock-client-ts/solid';
import { asKeyword } from '@pkgs/keyword-shared-ts/keyword';
import { createKvState } from '@pkgs/kv-root-client-ts/solid';
import { booleanKvCodec } from '@pkgs/kv-root-shared-ts/kv-state-codec';
import { defineContext } from '@pkgs/solid-context-client-ts/define-context';
import {
  type CoachCue,
  coachScript,
} from '@pkgs/tts-root-shared-ts/coach-script';
import {
  type Accessor,
  createEffect,
  createSignal,
  onCleanup,
  type ParentProps,
  untrack,
} from 'solid-js';

export type SpeakingAvatarSpeechArgs = {
  readonly text: string;
  readonly contextKey?: string | undefined;
  readonly enabled: boolean;
};

export type SpeakingAvatarSpeech = {
  readonly isLoading: Accessor<boolean>;
  readonly isSpeaking: Accessor<boolean>;
};

export type SpeakingAvatarSpeaker = (
  args: Accessor<SpeakingAvatarSpeechArgs>
) => SpeakingAvatarSpeech;

function createPreference(onHydrated?: () => void) {
  return createKvState<boolean>({
    key: asKeyword('ui/speaking-avatar-muted'),
    default: false,
    codec: booleanKvCodec(asKeyword('ui/value')),
    ...(onHydrated ? { onHydrated } : {}),
  });
}

const CoachVoiceContext = defineContext<{
  preference: ReturnType<typeof createPreference>;
  speech: SpeakingAvatarSpeech;
  say: (owner: object, cue: CoachCue) => void;
  cancel: (owner: object) => void;
}>('CoachVoice');

const QUIET_MS = 8000;
const REPEAT_MS = 30000;

function useCueCooldown() {
  const clock = useClock();
  let last = -Infinity;
  const heard = new Map<CoachCue, number>();
  return (cue: CoachCue) => {
    const now = clock.now();
    if (
      now - last < QUIET_MS ||
      now - (heard.get(cue) ?? -Infinity) < REPEAT_MS
    )
      return false;
    last = now;
    heard.set(cue, now);
    return true;
  };
}

export function CoachVoiceProvider(
  props: ParentProps<{ value: SpeakingAvatarSpeaker }>
) {
  const allow = useCueCooldown();
  const visibility = useOptionalVisibilityPort();
  let ready = false;
  const preference = createPreference(() => {
    ready = true;
  });
  const [muted, setMuted] = preference;
  const [line, setLine] = createSignal<SpeakingAvatarSpeechArgs>({
    text: '',
    enabled: false,
  });
  const speech = untrack(() => props.value(line));
  let owner: object | undefined;
  let sequence = 0;
  const stop = () => {
    owner = undefined;
    setLine({ text: '', enabled: false });
  };
  const context: ReturnType<typeof CoachVoiceContext.use> = {
    preference: [
      muted,
      (value) => {
        setMuted(value);
        stop();
      },
    ],
    speech,
    say: (source: object, cue: CoachCue) => {
      if (
        !ready ||
        untrack(muted) ||
        visibility?.isVisible() === false ||
        untrack(speech.isSpeaking) ||
        !allow(cue)
      )
        return;
      owner = source;
      setLine({
        text: coachScript[cue],
        enabled: true,
        contextKey: String(++sequence),
      });
    },
    cancel: (source: object) => {
      if (owner === source) stop();
    },
  };
  return (
    <CoachVoiceContext.Provider value={context}>
      {props.children}
    </CoachVoiceContext.Provider>
  );
}

export function useCoachVoice() {
  return CoachVoiceContext.useOptional();
}

export function useCoachMuted() {
  return useCoachVoice()?.preference ?? createPreference();
}

export function useCoachCue(scope?: Accessor<string>) {
  const voice = useCoachVoice();
  const owner = {};
  const cancel = () => voice?.cancel(owner);
  onCleanup(cancel);
  if (scope)
    createEffect(scope, (now, before) => {
      if (before !== undefined && now !== before) cancel();
    });
  return (cue: CoachCue) => voice?.say(owner, cue);
}
