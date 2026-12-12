import { pongConfig } from '@libs/pong-shared-ts/pong-config';
import {
  otherPongSide,
  type PongSide,
  type PongState,
} from '@libs/pong-shared-ts/pong-state';
import { pointValue } from '@libs/pong-shared-ts/pong-variant';
import { t } from '@lingui/core/macro';
import type { GameSimulationControls } from '@pkgs/turn-game-shared-ts/game-presentation';
import { nextPointWins, variantTip } from './pong-variant';

const config = pongConfig();

type PongServeViewer = {
  readonly name: (side: PongSide) => string;
  readonly own: PongSide | undefined;
  readonly banner: 'full' | 'count';
};

export type PongStatusViewer = {
  readonly name?: ((side: PongSide) => string) | undefined;
  readonly own?: PongSide | undefined;
  readonly banner?: 'full' | 'count' | undefined;
};

const sideName = (side: PongSide): string =>
  side === 'left' ? t`Left` : t`Right`;

export function pongStatus(
  state: PongState,
  controls: GameSimulationControls | undefined,
  viewer: PongStatusViewer = {}
): string {
  if (state.phase === 'completed')
    return t`Final score ${state.score.left}–${state.score.right}`;
  if (controls?.stale) return t`Reconnecting…`;
  if (controls?.paused) return t`Paused while a player returns`;
  if (state.phase === 'countdown')
    return serveStatus(state, {
      name: viewer.name ?? sideName,
      own: viewer.own,
      banner: viewer.banner ?? 'full',
    });
  return t`Keep the ball in play`;
}

function serveStatus(state: PongState, viewer: PongServeViewer): string {
  const { name, own, banner } = viewer;
  if (banner === 'count')
    return t`Serve in ${Math.ceil(state.countdown / config.tickRate)}`;
  const points = state.score.left + state.score.right;
  const scorer = points > 0 ? otherPongSide(state.servingToward) : null;
  const value = pointValue(state);
  const point =
    scorer === null
      ? variantTip(state)
      : value === 1
        ? t`${name(scorer)} scored`
        : t`${name(scorer)} scored ${value}`;
  return [
    point,
    matchPointLabel(state, scorer, name, own),
    t`Serve in ${Math.ceil(state.countdown / config.tickRate)}`,
  ]
    .filter((part) => part !== undefined)
    .join('\n');
}

function matchPointLabel(
  state: PongState,
  scorer: PongSide | null,
  name: (side: PongSide) => string,
  own: PongSide | undefined
): string | undefined {
  if (state.variant?.scoring === 'deuce')
    return nextPointWins(state) ? t`Match point` : undefined;
  const near = (side: PongSide) =>
    state.targetScore > 1 && state.score[side] === state.targetScore - 1;
  if (!near('left') && !near('right')) return undefined;
  if (near('left') && near('right')) return t`Match point`;
  const holder = near('left') ? 'left' : 'right';
  if (holder === scorer) return t`Match point`;
  return holder === own ? t`Your match point` : t`Match point: ${name(holder)}`;
}
