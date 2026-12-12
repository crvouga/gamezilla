import { useOptionalTimers } from '@pkgs/clock-client-ts/solid';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  omit,
  onSettled,
  Show,
  untrack,
} from 'solid-js';
import robotImage from '../../assets/fluent-emoji/robot.webp?inline';
import {
  type SpeakingAvatarSpeaker,
  type SpeakingAvatarSpeech,
  useCoachMuted,
  useCoachVoice,
} from '../coach-voice';
import { iconPixels } from '../create-icon/index';
import { AutomationArt } from '../illustration/index';
import { ResponsiveSurface } from '../responsive-surface/index';
import type { SoundIndicatorState } from '../sound-indicator/index';
import { SoundIndicator } from '../sound-indicator/index';
import { SpeechBubble } from '../speech-bubble/index';
import { Switch } from '../switch/index';
import { P } from '../text/index';

export { useCoachMuted } from '../coach-voice';

import styles from './coach-face.module.css';

export type {
  SpeakingAvatarSpeaker,
  SpeakingAvatarSpeech,
  SpeakingAvatarSpeechArgs,
} from '../coach-voice';

export type CoachMood =
  | 'calm'
  | 'pleased'
  | 'delighted'
  | 'kind'
  | 'curious'
  | 'thinking'
  | 'surprised'
  | 'concerned'
  | 'alarmed';

type CoachFaceProps = {
  readonly size: number;
  readonly mood: CoachMood;
  readonly speaking: boolean;
  /** Each new value is a small nod: the coach has something new to say. */
  readonly saying: string;
  readonly hushed: boolean;
};

const BLINK_EVERY_MS = 5200;

function createBlink(): () => number {
  const timers = useOptionalTimers();
  const [blinks, setBlinks] = createSignal(0);
  onSettled(() => {
    if (timers === undefined) return undefined;
    const blink = timers.setInterval(
      () => setBlinks((count) => count + 1),
      BLINK_EVERY_MS
    );
    return () => timers.clearInterval(blink);
  });
  return blinks;
}

function createNods(props: CoachFaceProps): () => number {
  const [nods, setNods] = createSignal(0);
  createEffect(
    () => props.saying,
    (words, before) => {
      if (before && words && words !== before && !untrack(() => props.hushed))
        setNods((count) => count + 1);
    }
  );
  return nods;
}

function turn(count: number): 'first' | 'even' | 'odd' {
  if (count === 0) return 'first';
  return count % 2 === 0 ? 'even' : 'odd';
}

function CoachFace(props: CoachFaceProps): JSX.Element {
  const blinks = createBlink();
  const nods = createNods(props);
  return (
    <span
      class={styles['face']}
      style={{ '--coach-art': `url("${robotImage}")` }}
      data-mood={props.mood}
      data-speaking={String(props.speaking)}
      data-nod={turn(nods())}
      data-blink={turn(blinks())}
      data-component="CoachFace"
    >
      <AutomationArt size={iconPixels(props.size)} />
      <For each={['left', 'right', 'mouth']}>
        {(part) => (
          <span class={styles['patch']} data-part={part} aria-hidden="true" />
        )}
      </For>
      <For each={['left', 'right']}>
        {(eye) => (
          <span class={styles['eye']} data-eye={eye} aria-hidden="true">
            <span class={styles['glow']} />
          </span>
        )}
      </For>
      <span class={styles['mouth']} aria-hidden="true" />
    </span>
  );
}

const DEFAULT_AVATAR_SIZE = 64;
const SOUND_BADGE_SIZE = 10;

export type SpeakingAvatarProps = Omit<
  JSX.HTMLAttributes<HTMLDivElement>,
  'children' | 'class' | 'style'
> & {
  message: string;
  /** Identifies the displayed position independently of its text. */
  contextKey?: string | undefined;
  /** Rendered above the bubble text (see `SpeechBubble`). */
  header?: JSX.Element | undefined;
  /** Show typing dots while waiting for the first words. */
  bubbleResolving?: boolean | undefined;
  /** Optional presentation binding for standalone previews without a coach provider. */
  speaker?: SpeakingAvatarSpeaker | undefined;
  avatarSize?: number | undefined;
  /** The face the coach makes while it says this. Defaults to `calm`. */
  mood?: CoachMood | undefined;
  /**
   * A standing remark rather than something new: it is shown, but neither
   * spoken aloud nor nodded at.
   */
  hushed?: boolean | undefined;
  /** Set false to show a purely decorative portrait. */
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

type AvatarHeadProps = CoachFaceProps & {
  readonly indicator: SoundIndicatorState;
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
    'hushed',
    'speak',
    'numberOfLines',
    'fixedHeight',
    'dataSet'
  );
}

function settingsTestId(
  dataSet: ComponentDataSet | undefined
): string | undefined {
  return dataSet?.['testid'] === undefined
    ? undefined
    : `${dataSet['testid']}-settings`;
}

function SpeakingAvatarColumn(
  props: AvatarHeadProps & { readonly hasSpeech: boolean }
): JSX.Element {
  const { t } = useLingui();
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
      <P variant="caption">{t`Coach`}</P>
    </div>
  );
}

function CoachSettings(props: {
  visible: boolean;
  close: () => void;
  muted: boolean;
  setMuted: (value: boolean) => void;
}) {
  const { t } = useLingui();
  return (
    <ResponsiveSurface
      visible={props.visible}
      closeDataSet={{ testid: 'coach-settings-close' }}
      onClose={props.close}
      title={t`Coach settings`}
      size="small"
      presentation="modal"
    >
      <Switch
        dataSet={{ testid: 'coach-mute' }}
        label={t`Mute coach`}
        value={props.muted}
        onValueChange={props.setMuted}
      />
      <P
        variant="caption"
        tone="secondary"
      >{t`Tips stay on screen when the voice is off.`}</P>
    </ResponsiveSurface>
  );
}

/**
 * `SpeakingAvatar` -- the coach's portrait, paired with the speech bubble that
 * holds what it is saying, in sync with TTS playback. Messages arrive as plain,
 * already-translated strings.
 *
 * Audio is injected: pass `speaker` or mount a `CoachVoiceProvider` above.
 * Without either, or with `speak={false}`, the portrait is decorative. With
 * audio, pressing it opens coach settings, where the persisted mute switch lives.
 *
 * @example
 * ```tsx
 * <SpeakingAvatar message="Your move" speaker={createSpeak} />
 * <SpeakingAvatar message="That wins the queen!" />
 * ```
 */
export function SpeakingAvatar(props: SpeakingAvatarProps): JSX.Element {
  const rest = speakingAvatarRest(props);
  const { t } = useLingui();
  const ambient = useCoachVoice();
  const [muted, setMuted] = useCoachMuted();
  const [settings, setSettings] = createSignal(false);
  const preview = createMemo(() => ({
    text: props.message,
    contextKey: props.contextKey,
    enabled: false,
  }));
  const speech = untrack(() =>
    props.speak === false
      ? SILENT
      : (ambient?.speech ?? props.speaker?.(preview) ?? SILENT)
  );
  return (
    <div
      class="box flex-row items-center px-1 py-2 gap-1 min-w-0"
      {...rest}
      data-muted={String(muted())}
      data-speaking={String(speech.isSpeaking())}
      data-loading={String(speech.isLoading())}
      {...dataAttrs({ component: 'SpeakingAvatar', ...props.dataSet })}
    >
      <SpeakingAvatarColumn
        hasSpeech={speech !== SILENT}
        size={props.avatarSize ?? DEFAULT_AVATAR_SIZE}
        mood={
          props.bubbleResolving === true ? 'thinking' : (props.mood ?? 'calm')
        }
        speaking={speech.isSpeaking()}
        saying={props.message}
        hushed={props.hushed === true}
        indicator={resolveIndicatorState(muted(), speech.isSpeaking())}
        label={t`Coach settings`}
        onPress={() => setSettings(true)}
        testId={settingsTestId(props.dataSet)}
      />
      <CoachSettings
        visible={settings()}
        close={() => setSettings(false)}
        muted={muted()}
        setMuted={setMuted}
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
