import { asKeyword } from '@pkgs/keyword-shared-ts/keyword';
import { createKvState } from '@pkgs/kv-root-client-ts/solid';
import { booleanKvCodec } from '@pkgs/kv-root-shared-ts/kv-state-codec';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { defineContext } from '@pkgs/solid-context-client-ts/define-context';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import {
  type Accessor,
  createMemo,
  createSignal,
  omit,
  Show,
  untrack,
} from 'solid-js';
import type { SoundIndicatorState } from '../sound-indicator/index';
import { SoundIndicator } from '../sound-indicator/index';
import { SpeechBubble } from '../speech-bubble/index';
import { useUiCue } from '../theme-context/index';
import { CoachFace, type CoachFaceProps } from './coach-face';

export type { CoachMood } from './coach-face';

const MUTED_ROW_KEY = asKeyword('ui/speaking-avatar-muted');
const MUTED_VALUE_ATTR = asKeyword('ui/value');
const MUTED_CODEC = booleanKvCodec(MUTED_VALUE_ATTR);

const DEFAULT_AVATAR_SIZE = 64;
const SOUND_BADGE_SIZE = 10;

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

const CoachVoiceContext = defineContext<SpeakingAvatarSpeaker>('CoachVoice');

export const CoachVoiceProvider = CoachVoiceContext.Provider;

export function useCoachVoice(): SpeakingAvatarSpeaker | undefined {
  return CoachVoiceContext.useOptional();
}

export type SpeakingAvatarProps = Omit<
  JSX.HTMLAttributes<HTMLDivElement>,
  'children' | 'class' | 'style'
> & {
  message: string;
  /** Cancels old speech when the described position changes, even for identical text. */
  contextKey?: string | undefined;
  /** Rendered above the bubble text (see `SpeechBubble`). */
  header?: JSX.Element | undefined;
  /**
   * When true, the speech bubble shows the typing indicator (e.g. while an
   * LLM-backed coach line is loading). TTS stays off until this is false and
   * `message` is non-empty.
   */
  bubbleResolving?: boolean | undefined;
  /**
   * Injected TTS binding (see module docs). Read once at mount. Defaults to
   * the ambient `CoachVoiceProvider`'s.
   */
  speaker?: SpeakingAvatarSpeaker | undefined;
  avatarSize?: number | undefined;
  /** How the coach feels about what it says. Defaults to `calm`. */
  mood?: CoachFaceProps['mood'] | undefined;
  /**
   * When `true` (default), audio playback is permitted (given a `speaker`).
   * `'tap'` keeps the coach quiet until its portrait is pressed, for a
   * greeting on a screen the player only passes through.
   * When `false`, audio is permanently off and the mute toggle / indicator
   * are hidden. Read once at mount.
   */
  speak?: boolean | 'tap' | undefined;
  /** Lines reserved inside the speech bubble. Defaults to `2`. */
  numberOfLines?: number | undefined;
  /** The bubble keeps exactly `numberOfLines` of height (`SpeechBubble`). */
  fixedHeight?: boolean | undefined;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
};

const SILENT: SpeakingAvatarSpeech = {
  isLoading: () => false,
  isSpeaking: () => false,
};

function resolveIndicatorState(
  muted: boolean,
  isSpeaking: boolean
): SoundIndicatorState {
  if (muted) return 'muted';
  if (isSpeaking) return 'playing';
  return 'idle';
}

type AvatarHeadProps = CoachFaceProps & {
  readonly indicator: SoundIndicatorState;
  readonly pressed: boolean;
  readonly label: string;
  readonly onPress: () => void;
  readonly testId: string | undefined;
};

function AvatarHead(props: AvatarHeadProps): JSX.Element {
  return (
    <SdkButton
      class="clickable clickableTint relative self-center rounded-full"
      type="button"
      onClick={() => props.onPress()}
      aria-pressed={props.pressed ? 'true' : 'false'}
      aria-label={props.label}
      data-testid={props.testId}
    >
      <CoachFace {...props} />
      <div class="box absolute right-0 bottom-0">
        <SoundIndicator
          state={props.indicator}
          size={SOUND_BADGE_SIZE}
          backgroundColor="surfaceElevated"
          color="text"
          mutedColor="textSecondary"
        />
      </div>
    </SdkButton>
  );
}

function speakingAvatarRest(props: SpeakingAvatarProps) {
  return omit(
    props,
    'message',
    'contextKey',
    'header',
    'bubbleResolving',
    'speaker',
    'avatarSize',
    'mood',
    'speak',
    'numberOfLines',
    'fixedHeight',
    'dataSet'
  );
}

function muteTestId(dataSet: ComponentDataSet | undefined): string | undefined {
  return dataSet?.['testid'] === undefined
    ? undefined
    : `${dataSet['testid']}-mute`;
}

function SpeakingAvatarColumn(
  props: AvatarHeadProps & { readonly hasSpeech: boolean }
): JSX.Element {
  return (
    <div class="box items-center shrink-0">
      <Show
        when={props.hasSpeech}
        fallback={
          <div class="box self-center">
            <CoachFace {...props} />
          </div>
        }
      >
        <AvatarHead {...props} />
      </Show>
    </div>
  );
}

const MUTED_STATE = {
  key: MUTED_ROW_KEY,
  default: false,
  codec: MUTED_CODEC,
};

const PRESENT_STATE = {
  key: asKeyword('ui/coach-present'),
  default: true,
  codec: MUTED_CODEC,
};

export function useCoachPresent() {
  return createKvState<boolean>(PRESENT_STATE);
}

export function useCoachMuted() {
  return createKvState<boolean>(MUTED_STATE);
}

function createSpeechSwitch(onTap: Accessor<boolean>) {
  const { t } = useLingui();
  const cue = useUiCue();
  const [muted, setMuted] = useCoachMuted();
  const [asked, setAsked] = createSignal(false);
  const silent = () => (onTap() ? !asked() : muted());
  return {
    silent,
    label: () => {
      if (onTap()) return asked() ? t`Stop coach` : t`Hear coach`;
      return muted() ? t`Unmute coach` : t`Mute coach`;
    },
    press: () => {
      cue(silent() ? 'toggle-on' : 'toggle-off');
      if (onTap()) setAsked((now) => !now);
      else setMuted((now) => !now);
    },
  };
}

/**
 * `SpeakingAvatar` -- the coach's portrait, paired with the speech bubble that
 * holds what it is saying, in sync with TTS playback.
 *
 * Purely presentational: the message comes in as a plain string. Callers
 * resolve any i18n upstream before passing it in.
 *
 * Audio is injected: pass `speaker` -- structurally `createSpeak` from
 * `@pkgs/tts/solid` -- or mount a `CoachVoiceProvider` above. Without either,
 * or with `speak={false}`, audio is permanently off and the mute toggle /
 * indicator are hidden.
 *
 * Mute affordance: when audio is possible, clicking the portrait toggles a
 * `muted` flag persisted via `createKvState` (survives reloads when an ambient
 * `<KvProvider>` is mounted; in-memory otherwise). A `SoundIndicator` in the
 * bottom-right of the head shows `'idle'` / `'playing'` / `'muted'`.
 *
 * @example
 * ```tsx
 * <SpeakingAvatar message="Your move" speaker={createSpeak} />
 * <SpeakingAvatar message="That wins the queen!" />
 * ```
 */
export function SpeakingAvatar(props: SpeakingAvatarProps): JSX.Element {
  const rest = speakingAvatarRest(props);
  const ambient = useCoachVoice();
  const createSpeech = untrack(() =>
    props.speak === false ? undefined : (props.speaker ?? ambient)
  );
  const toggle = createSpeechSwitch(() => props.speak === 'tap');
  const speechArgs = createMemo<SpeakingAvatarSpeechArgs>(() => ({
    text: props.message,
    contextKey: props.contextKey,
    enabled:
      !toggle.silent() &&
      props.bubbleResolving !== true &&
      props.message.trim().length > 0,
  }));
  const speech = createSpeech === undefined ? SILENT : createSpeech(speechArgs);

  return (
    <div
      class="box flex-row items-center px-4 gap-1 min-w-0"
      {...rest}
      data-muted={String(toggle.silent())}
      data-speaking={String(speech.isSpeaking())}
      data-loading={String(speech.isLoading())}
      {...dataAttrs({ component: 'SpeakingAvatar', ...props.dataSet })}
    >
      <SpeakingAvatarColumn
        hasSpeech={createSpeech !== undefined}
        size={props.avatarSize ?? DEFAULT_AVATAR_SIZE}
        mood={
          props.bubbleResolving === true ? 'thinking' : (props.mood ?? 'calm')
        }
        speaking={speech.isSpeaking()}
        saying={props.message}
        indicator={resolveIndicatorState(toggle.silent(), speech.isSpeaking())}
        pressed={toggle.silent()}
        label={toggle.label()}
        onPress={toggle.press}
        testId={muteTestId(props.dataSet)}
      />
      <SpeechBubble
        text={props.message}
        loading={speech.isLoading() || props.bubbleResolving === true}
        header={props.header}
        numberOfLines={props.numberOfLines}
        fixedHeight={props.fixedHeight}
      />
    </div>
  );
}
