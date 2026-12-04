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
  'check-on': 0.36,
  'check-off': 0.32,
  'toggle-on': 0.38,
  'toggle-off': 0.34,
  'press-primary': 0.5,
  retry: 0.5,
  confirm: 0.6,
  'press-destructive': 0.65,
  'validation-success': 0.7,
  'validation-error': 0.8,
  copy: 0.8,
  archive: 0.85,
  delete: 0.9,
  'drop-accepted': 0.9,
  'drop-rejected': 0.9,
  info: 0.85,
  toast: 0.85,
  success: 1,
  error: 1,
  warning: 1,
  'space-joined': 1,
  'space-left': 1,
  'friend-request-sent': 1,
  'friend-request-accepted': 1,
  'friend-request-declined': 1,
  notification: 1,
  'connection-lost': 1,
  'connection-restored': 1,
  'space-person-joined': 0.85,
  'space-person-left': 0.85,
  'friend-online': 0.8,
  'friend-offline': 0.75,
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
