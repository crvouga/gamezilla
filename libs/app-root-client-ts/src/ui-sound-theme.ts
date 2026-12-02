import type { Clock } from '@pkgs/clock-shared-ts/types';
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
  'success-subtle': Sounds.feedback.successSubtle,
  error: Sounds.feedback.error,
  failure: Sounds.feedback.failure,
  warning: Sounds.feedback.warning,
  info: Sounds.feedback.info,
  confirm: Sounds.feedback.confirmation,
  cancel: Sounds.feedback.cancel,
  undo: Sounds.feedback.undo,
  retry: Sounds.feedback.retry,
  toast: Sounds.notifications.notification,
  copy: Sounds.feedback.successSubtle,
  delete: Sounds.misc.delete,
  refresh: Sounds.misc.refresh,
  'drop-accepted': Sounds.misc.uploadComplete,
  'drop-rejected': Sounds.feedback.failureSubtle,
  send: Sounds.chat.send,
  receive: Sounds.chat.receive,
  search: Sounds.misc.search,
  favorite: Sounds.misc.favorite,
  unfavorite: Sounds.misc.unfavorite,
  pin: Sounds.misc.pin,
  archive: Sounds.misc.archive,
  share: Sounds.misc.share,
  'space-joined': Sounds.social.roomJoined,
  'space-left': Sounds.social.roomLeft,
  'friend-request-sent': Sounds.social.friendRequestReceived,
  'friend-request-accepted': Sounds.social.friendRequestAccepted,
  'friend-request-declined': Sounds.social.friendRequestDeclined,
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
  'success-subtle',
  'error',
  'failure',
  'warning',
  'info',
  'toast',
  'copy',
  'space-joined',
  'space-left',
  'friend-request-sent',
  'friend-request-accepted',
  'friend-request-declined',
]);

export function quietMsAfter(cue: UiCue): number {
  if (cue === 'tick') return TICK_QUIET_MS;
  return OUTCOME_CUES.has(cue) ? OUTCOME_QUIET_MS : REPEAT_QUIET_MS;
}

export function createPolicedCuePort(
  play: (sound: SoundId) => void,
  clock: Clock
): UiCuePort {
  const lastAt = new Map<UiCue, number>();
  return (cue) => {
    const now = clock.now();
    const last = lastAt.get(cue);
    if (last !== undefined && now - last < quietMsAfter(cue)) return;
    lastAt.set(cue, now);
    play(UI_SOUND_THEME[cue]);
  };
}
