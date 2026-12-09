import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { HapticKind, HapticsPort } from '@pkgs/device-shared-ts/haptics';
import { SONIC_LAYER_NAMES } from '@pkgs/sounds-shared-ts/sonic-identity';
import type { PlaySoundOptions } from '@pkgs/sounds-shared-ts/sound-engine';
import type { SoundId } from '@pkgs/sounds-shared-ts/sound-id';
import { Sounds } from '@pkgs/sounds-shared-ts/sound-id';
import { getSoundLayer } from '@pkgs/sounds-shared-ts/sound-layers';
import type { UiCue, UiCuePort } from '@pkgs/ui-root-client-ts/theme-context';
import { createUiCuePort } from '@pkgs/ui-root-client-ts/ui-cue-policy';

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

export const UI_HAPTIC_THEME: Readonly<Partial<Record<UiCue, HapticKind>>> = {
  'press-primary': 'selection',
  pick: 'selection',
  choose: 'selection',
  'toggle-on': 'selection',
  'check-on': 'selection',
  commit: 'selection',
  'picker-select': 'selection',
  success: 'success',
  'validation-success': 'success',
  confirm: 'success',
  'friend-request-accepted': 'success',
  'space-left': 'selection',
  'space-person-joined': 'selection',
  'space-person-left': 'selection',
  error: 'error',
  'validation-error': 'error',
  'press-destructive': 'error',
};

function cueWeight(cue: UiCue): number {
  const layer = getSoundLayer(UI_SOUND_THEME[cue]);
  return layer === undefined ? 0 : SONIC_LAYER_NAMES.indexOf(layer);
}

export function createPolicedCuePort(
  play: (sound: SoundId, options?: PlaySoundOptions) => void,
  clock: Clock,
  haptics?: HapticsPort
): UiCuePort {
  return createUiCuePort({
    now: () => clock.now(),
    play: (cue, options) => {
      play(UI_SOUND_THEME[cue], options);
      const haptic = UI_HAPTIC_THEME[cue];
      if (haptic !== undefined && haptics !== undefined) {
        haptics[haptic]();
      }
    },
    weight: cueWeight,
  });
}
