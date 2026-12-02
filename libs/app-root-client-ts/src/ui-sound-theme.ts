import type { Clock } from '@pkgs/clock-shared-ts/types';
import { getManifestEntry } from '@pkgs/sounds-shared-ts/manifest';
import { SONIC_LAYER_NAMES } from '@pkgs/sounds-shared-ts/sonic-identity';
import type { SoundId } from '@pkgs/sounds-shared-ts/sound-id';
import { Sounds } from '@pkgs/sounds-shared-ts/sound-id';
import type { UiCue, UiCuePort } from '@pkgs/ui-root-client-ts/theme-context';

export const UI_SOUND_THEME: Readonly<Record<UiCue, SoundId>> = {
  press: Sounds.navigation.click,
  'press-primary': Sounds.navigation.clickPrimary,
  'press-secondary': Sounds.navigation.clickSecondary,
  'press-destructive': Sounds.navigation.clickDestructive,
  tab: Sounds.navigation.tabSwitch,
  forward: Sounds.navigation.forward,
  back: Sounds.navigation.back,
  'page-forward': Sounds.navigation.pageForward,
  'page-back': Sounds.navigation.pageBack,
  'modal-open': Sounds.navigation.modalOpen,
  'modal-close': Sounds.navigation.modalClose,
  'menu-open': Sounds.navigation.dropdownOpen,
  expand: Sounds.navigation.accordionExpand,
  collapse: Sounds.navigation.accordionCollapse,
  pick: Sounds.navigation.dropdownSelect,
  choose: Sounds.forms.radioSelect,
  'toggle-on': Sounds.forms.toggleOn,
  'toggle-off': Sounds.forms.toggleOff,
  'check-on': Sounds.forms.checkboxOn,
  'check-off': Sounds.forms.checkboxOff,
  tick: Sounds.forms.sliderTick,
  commit: Sounds.forms.sliderCommit,
  'step-up': Sounds.forms.stepperUp,
  'step-down': Sounds.forms.stepperDown,
  'picker-open': Sounds.forms.pickerOpen,
  'picker-select': Sounds.forms.pickerSelect,
  'validation-error': Sounds.forms.validationError,
  'validation-success': Sounds.forms.validationSuccess,
  success: Sounds.feedback.success,
  error: Sounds.feedback.error,
  warning: Sounds.feedback.warning,
  info: Sounds.feedback.info,
  confirm: Sounds.feedback.confirmation,
  cancel: Sounds.feedback.cancel,
  retry: Sounds.feedback.retry,
  toast: Sounds.feedback.info,
  copy: Sounds.feedback.successSubtle,
  delete: Sounds.misc.delete,
  'drop-accepted': Sounds.misc.uploadComplete,
  'drop-rejected': Sounds.feedback.failureSubtle,
  archive: Sounds.misc.archive,
  'space-joined': Sounds.social.roomJoined,
  'space-left': Sounds.social.roomLeft,
  'friend-request-sent': Sounds.social.friendRequestReceived,
  'friend-request-accepted': Sounds.social.friendRequestAccepted,
  'friend-request-declined': Sounds.social.friendRequestDeclined,
  notification: Sounds.notifications.notification,
  'connection-lost': Sounds.multiplayer.disconnected,
  'connection-restored': Sounds.multiplayer.connectionRestored,
  'space-person-joined': Sounds.social.playerJoined,
  'space-person-left': Sounds.social.playerLeft,
  'friend-online': Sounds.social.friendOnline,
  'friend-offline': Sounds.social.friendOffline,
};

export const HOT_CUES: readonly UiCue[] = [
  'press-primary',
  'press-secondary',
  'tab',
  'toggle-on',
  'toggle-off',
  'modal-open',
  'modal-close',
  'success',
  'error',
];

export const REPEAT_QUIET_MS = 30;
export const TICK_QUIET_MS = 45;
export const OUTCOME_QUIET_MS = 250;

const OUTCOME_CUES: ReadonlySet<UiCue> = new Set<UiCue>([
  'success',
  'error',
  'warning',
  'info',
  'toast',
  'copy',
  'space-joined',
  'space-left',
  'friend-request-sent',
  'friend-request-accepted',
  'friend-request-declined',
  'validation-error',
  'validation-success',
  'notification',
  'connection-lost',
  'connection-restored',
  'space-person-joined',
  'space-person-left',
  'friend-online',
  'friend-offline',
]);

export function quietMsAfter(cue: UiCue): number {
  if (cue === 'tick') return TICK_QUIET_MS;
  return OUTCOME_CUES.has(cue) ? OUTCOME_QUIET_MS : REPEAT_QUIET_MS;
}

export function heaviestSound(sounds: readonly SoundId[]): SoundId | undefined {
  let heaviest: SoundId | undefined;
  let heaviestWeight = -1;
  for (const sound of sounds) {
    const weight = layerWeight(sound);
    if (weight > heaviestWeight) {
      heaviest = sound;
      heaviestWeight = weight;
    }
  }
  return heaviest;
}

function layerWeight(sound: SoundId): number {
  const layer = getManifestEntry(sound)?.layer;
  return layer === undefined ? 0 : SONIC_LAYER_NAMES.indexOf(layer);
}

export function createPolicedCuePort(
  play: (sound: SoundId) => void,
  clock: Clock
): UiCuePort {
  const lastAt = new Map<UiCue, number>();
  let gesture: SoundId[] = [];
  const settleGesture = (): void => {
    const heaviest = heaviestSound(gesture);
    gesture = [];
    if (heaviest !== undefined) play(heaviest);
  };
  return (cue) => {
    const now = clock.now();
    const last = lastAt.get(cue);
    if (last !== undefined && now - last < quietMsAfter(cue)) return;
    lastAt.set(cue, now);
    gesture.push(UI_SOUND_THEME[cue]);
    if (gesture.length === 1) void Promise.resolve().then(settleGesture);
  };
}
