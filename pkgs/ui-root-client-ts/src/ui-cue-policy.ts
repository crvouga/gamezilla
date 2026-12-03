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

type CuePlayback = { readonly volume: number };

const NAVIGATION_PLAYBACK: Partial<Record<UiCue, CuePlayback>> = {
  tab: { volume: 0.22 },
  forward: { volume: 0.35 },
  back: { volume: 0.35 },
};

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
    if (cue !== undefined) options.play(cue, NAVIGATION_PLAYBACK[cue]);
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
