import type { PongState } from '@libs/pong-shared-ts/pong-state';
import {
  pointValue,
  suddenDeathTarget,
  winsPointTarget,
} from '@libs/pong-shared-ts/pong-variant';
import { t } from '@lingui/core/macro';
import { createMemo } from 'solid-js';

export function matchGoal(state: PongState): string {
  if (state.variant?.scoring === 'deuce')
    return t`To ${state.targetScore}, win by 2 · cap ${suddenDeathTarget(state)}`;
  return t`First to ${state.targetScore}`;
}

export function variantTip(state: PongState): string | undefined {
  const variant = state.variant;
  if (!variant) return undefined;
  if (variant.scoring === 'rally') return t`2 returns → ×2\n4 returns → ×3`;
  if (variant.scoring === 'deuce' && !variant.spin) return undefined;
  return t`Move at contact to curve the ball.`;
}

function deuceLine(state: PongState): string {
  const { left, right } = state.score;
  if (Math.min(left, right) < state.targetScore - 1)
    return t`To ${state.targetScore} · Cap ${suddenDeathTarget(state)}`;
  if (left === right)
    return left === suddenDeathTarget(state) - 1 ? t`Sudden death` : t`Deuce`;
  return left > right ? t`Advantage left` : t`Advantage right`;
}

function stakes(state: PongState): string {
  const variant = state.variant;
  if (!variant) return '';
  if (state.phase === 'completed') return t`Best rally · ${variant.best}`;
  if (variant.scoring === 'deuce') return deuceLine(state);
  if (variant.scoring === 'rally')
    return t`Rally ${variant.rally} · ×${pointValue(state)}`;
  return t`Rally ${variant.rally} · Best ${variant.best}`;
}

function sameDisplay(a: PongState, b: PongState): boolean {
  if (!a.variant || !b.variant) return a.variant === b.variant;
  return (
    a.phase === b.phase &&
    a.score.left === b.score.left &&
    a.score.right === b.score.right &&
    a.targetScore === b.targetScore &&
    sameRally(a.variant, b.variant)
  );
}

function sameRally(
  a: NonNullable<PongState['variant']>,
  b: NonNullable<PongState['variant']>
): boolean {
  return (
    a.scoring === b.scoring &&
    a.spin === b.spin &&
    a.rally === b.rally &&
    a.best === b.best &&
    Math.sign(a.curve) === Math.sign(b.curve)
  );
}

export function useVariantDisplay(state: () => PongState) {
  const shown = createMemo(state, { equals: sameDisplay });
  const label = createMemo(() => {
    const mode = shown().variant;
    if (!mode) return '';
    if (!mode.spin)
      return mode.scoring === 'deuce' ? t`Win by two` : t`Rally bonus`;
    if (mode.curve > 0) return t`Spin ↓`;
    if (mode.curve < 0) return t`Spin ↑`;
    return mode.scoring === 'deuce' ? t`Spin · Win by two` : t`Spin`;
  });
  const detail = createMemo(() => stakes(shown()));
  const display = { label, detail };
  return createMemo(() => (shown().variant ? display : undefined));
}

export function nextPointWins(state: PongState): boolean {
  return (
    winsPointTarget(state, 'left', state.score.left + 1) ||
    winsPointTarget(state, 'right', state.score.right + 1)
  );
}
