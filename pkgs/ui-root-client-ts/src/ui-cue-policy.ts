import type { UiCue, UiCuePort } from './theme-context/index';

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

export type CuePlayback = { readonly volume: number };

const CUE_VOLUME: Readonly<Record<UiCue, number>> = {
  tab: 0.14,
  forward: 0.18,
  back: 0.18,
  'page-forward': 0.18,
  'page-back': 0.18,
  'modal-open': 0.16,
  'modal-close': 0.14,
  'menu-open': 0.16,
  expand: 0.16,
  collapse: 0.14,
  'picker-open': 0.16,
  cancel: 0.14,
  tick: 0.2,
  pick: 0.24,
  press: 0.25,
  choose: 0.26,
  'picker-select': 0.26,
  'press-secondary': 0.28,
  'step-up': 0.28,
  'step-down': 0.28,
  commit: 0.32,
  'check-on': 0.34,
  'check-off': 0.3,
  'toggle-on': 0.36,
  'toggle-off': 0.32,
  'press-primary': 0.42,
  retry: 0.42,
  confirm: 0.48,
  'press-destructive': 0.55,
  'space-joined': 0.45,
  'space-left': 0.45,
  'validation-success': 0.5,
  copy: 0.55,
  success: 0.55,
  info: 0.6,
  toast: 0.6,
  archive: 0.65,
  'drop-accepted': 0.65,
  'validation-error': 0.75,
  delete: 0.75,
  'drop-rejected': 0.75,
  'friend-request-sent': 0.7,
  'friend-request-declined': 0.7,
  'space-person-joined': 0.65,
  'space-person-left': 0.65,
  'friend-online': 0.65,
  'friend-offline': 0.6,
  error: 1,
  warning: 1,
  'friend-request-accepted': 1,
  notification: 0.95,
  'connection-lost': 0.95,
  'connection-restored': 0.9,
};

export function cuePlaybackVolume(cue: UiCue): number {
  return CUE_VOLUME[cue];
}

export function quietMsAfter(cue: UiCue): number {
  if (cue === 'tick') return TICK_QUIET_MS;
  return OUTCOME_CUES.has(cue) ? OUTCOME_QUIET_MS : REPEAT_QUIET_MS;
}

export function createUiCuePort(options: {
  readonly now: () => number;
  readonly play: (cue: UiCue, playback?: CuePlayback) => void;
  readonly weight: (cue: UiCue) => number;
}): UiCuePort {
  const lastAt = new Map<UiCue, number>();
  let pending: UiCue | undefined;
  const settleGesture = (): void => {
    const cue = pending;
    pending = undefined;
    if (cue !== undefined) options.play(cue, { volume: CUE_VOLUME[cue] });
  };
  return (cue) => {
    const now = options.now();
    const last = lastAt.get(cue);
    if (last !== undefined && now - last < quietMsAfter(cue)) return;
    lastAt.set(cue, now);
    if (pending === undefined) {
      pending = cue;
      void Promise.resolve().then(settleGesture);
    } else if (options.weight(cue) > options.weight(pending)) {
      pending = cue;
    }
  };
}
