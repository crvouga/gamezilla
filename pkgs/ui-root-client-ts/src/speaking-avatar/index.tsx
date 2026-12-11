import { asKeyword } from '@pkgs/keyword-shared-ts/keyword';
import { createKvState } from '@pkgs/kv-root-client-ts/solid';
import { booleanKvCodec } from '@pkgs/kv-root-shared-ts/kv-state-codec';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { type Accessor, createMemo, omit, Show, untrack } from 'solid-js';
import { iconPixels } from '../create-icon/index';
import { AutomationArt } from '../illustration/index';
import type { SoundIndicatorState } from '../sound-indicator/index';
import { SoundIndicator } from '../sound-indicator/index';
import { SpeechBubble } from '../speech-bubble/index';
import { useUiCue } from '../theme-context/index';
import { VisuallyHidden } from '../visually-hidden/index';

const MUTED_ROW_KEY = asKeyword('ui/speaking-avatar-muted');
const MUTED_VALUE_ATTR = asKeyword('ui/value');
const MUTED_CODEC = booleanKvCodec(MUTED_VALUE_ATTR);

const DEFAULT_AVATAR_SIZE = 56;
const SOUND_BADGE_SIZE = 12;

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
  /** Injected TTS binding (see module docs). Read once at mount. */
  speaker?: SpeakingAvatarSpeaker | undefined;
  avatarSize?: number | undefined;
  /**
   * When `true` (default), audio playback is permitted (given a `speaker`).
   * When `false`, audio is permanently off and the mute toggle / indicator
   * are hidden. Read once at mount.
   */
  speak?: boolean | undefined;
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

function AvatarHead(props: {
  size: number;
  muted: boolean;
  indicator: SoundIndicatorState;
  onToggle: () => void;
  testId: string | undefined;
}): JSX.Element {
  const { t } = useLingui();
  const cue = useUiCue();
  return (
    <SdkButton
      class="clickable clickableTint relative self-center rounded-full"
      type="button"
      onClick={() => {
        cue(props.muted ? 'toggle-on' : 'toggle-off');
        props.onToggle();
      }}
      aria-pressed={props.muted ? 'true' : 'false'}
      aria-label={props.muted ? t`Unmute coach` : t`Mute coach`}
      data-testid={props.testId}
    >
      <AutomationArt size={iconPixels(props.size)} />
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

function SpeakingAvatarColumn(props: {
  hasSpeech: boolean;
  size: number;
  muted: boolean;
  indicator: SoundIndicatorState;
  onToggle: () => void;
  testId: string | undefined;
}): JSX.Element {
  return (
    <div class="box items-center shrink-0">
      <Show
        when={props.hasSpeech}
        fallback={
          <div class="box self-center">
            <AutomationArt size={iconPixels(props.size)} />
          </div>
        }
      >
        <AvatarHead
          size={props.size}
          muted={props.muted}
          indicator={props.indicator}
          onToggle={props.onToggle}
          testId={props.testId}
        />
      </Show>
      <VisuallyHidden>
        <Trans>Coach</Trans>
      </VisuallyHidden>
    </div>
  );
}

/**
 * `SpeakingAvatar` -- the robot portrait, paired with a speech bubble that slides+fades in whenever
 * the message changes, in sync with TTS playback.
 *
 * Purely presentational: the message comes in as a plain string. Callers
 * resolve any i18n upstream before passing it in.
 *
 * Audio is injected: pass `speaker` -- structurally `createSpeak` from
 * `@pkgs/tts/solid` (bind a voice in a closure:
 * `speaker={(args) => createSpeak(() => ({ ...args(), voice: Voices.David }))}`).
 * Without a `speaker`, or with `speak={false}`, audio is permanently off and
 * the in-component mute toggle / indicator are hidden.
 *
 * Mute affordance: when audio is possible, clicking the avatar head toggles a
 * `muted` flag persisted via `createKvState` (survives reloads when an ambient
 * `<KvProvider>` is mounted; in-memory otherwise). A `SoundIndicator` in the
 * bottom-right of the head shows `'idle'` / `'playing'` / `'muted'`.
 *
 * @example
 * ```tsx
 * <SpeakingAvatar message="Your move" speaker={createSpeak} />
 * <SpeakingAvatar message="silent" />
 * ```
 */
export function SpeakingAvatar(props: SpeakingAvatarProps): JSX.Element {
  const rest = speakingAvatarRest(props);
  const createSpeech = untrack(() =>
    props.speak === false ? undefined : props.speaker
  );
  const size = () => props.avatarSize ?? DEFAULT_AVATAR_SIZE;
  const [muted, setMuted] = createKvState<boolean>({
    key: MUTED_ROW_KEY,
    default: false,
    codec: MUTED_CODEC,
  });
  const speechArgs = createMemo<SpeakingAvatarSpeechArgs>(() => ({
    text: props.message,
    contextKey: props.contextKey,
    enabled:
      !muted() &&
      props.bubbleResolving !== true &&
      props.message.trim().length > 0,
  }));
  const speech = createSpeech === undefined ? SILENT : createSpeech(speechArgs);
  const indicator = () => resolveIndicatorState(muted(), speech.isSpeaking());

  return (
    <div
      class="box flex-row items-center px-3 py-2 gap-2 min-w-0"
      {...rest}
      data-muted={String(muted())}
      data-speaking={String(speech.isSpeaking())}
      data-loading={String(speech.isLoading())}
      {...dataAttrs({ component: 'SpeakingAvatar', ...props.dataSet })}
    >
      <SpeakingAvatarColumn
        hasSpeech={createSpeech !== undefined}
        size={size()}
        muted={muted()}
        indicator={indicator()}
        onToggle={() => setMuted((m) => !m)}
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
