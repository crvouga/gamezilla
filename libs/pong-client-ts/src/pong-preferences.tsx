import { gamePreferences } from '@libs/game-menu-client-ts/game-preferences';
import { t } from '@lingui/core/macro';

const pong = gamePreferences('pong');

export const dragSensitivity = pong.choice('drag-sensitivity', {
  title: () => t`Drag sensitivity`,
  caption: () =>
    t`How far your paddle travels for each drag. Higher reaches the edges with a shorter drag.`,
  default: 'normal',
  options: [
    { key: 'normal', label: () => t`Normal` },
    { key: 'high', label: () => t`High` },
    { key: 'highest', label: () => t`Highest` },
  ],
});

export const serveBanner = pong.choice('serve-banner', {
  title: () => t`Serve banner`,
  caption: () => t`What the court says between points.`,
  default: 'full',
  options: [
    { key: 'full', label: () => t`Score and count` },
    { key: 'count', label: () => t`Count only` },
    { key: 'off', label: () => t`Hidden` },
  ],
});

export const courtNames = pong.toggle('court-names', {
  title: () => t`Names on the court`,
  caption: () => t`Say who plays each side beside the score.`,
  default: true,
});

const REACH: Readonly<Record<string, number>> = {
  normal: 1,
  high: 1.3,
  highest: 1.6,
};

export function reachedTarget(
  target: number,
  sensitivity: string,
  anchor = 0.5
): number {
  const gain = REACH[sensitivity] ?? 1;
  return Math.max(0, Math.min(1, anchor + (target - anchor) * gain));
}
