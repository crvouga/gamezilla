import { pongConfig } from '@libs/pong-shared-ts/pong-config';
import {
  otherPongSide,
  type PongSide,
  type PongState,
} from '@libs/pong-shared-ts/pong-state';
import { t } from '@lingui/core/macro';
import type { GameSimulationControls } from '@pkgs/turn-game-shared-ts/game-presentation';

const config = pongConfig();

export function pongStatus(
  state: PongState,
  controls: GameSimulationControls | undefined,
  name: (side: PongSide) => string = (side) =>
    side === 'left' ? t`Left` : t`Right`,
  own?: PongSide,
  banner: 'full' | 'count' = 'full'
): string {
  if (state.phase === 'completed')
    return t`Final score ${state.score.left}–${state.score.right}`;
  if (controls?.stale) return t`Reconnecting…`;
  if (controls?.paused) return t`Paused while a player returns`;
  if (state.phase === 'countdown')
    return serveStatus(state, name, own, banner);
  return t`Keep the ball in play`;
}

function serveStatus(
  state: PongState,
  name: (side: PongSide) => string,
  own: PongSide | undefined,
  banner: 'full' | 'count'
): string {
  if (banner === 'count')
    return t`Serve in ${Math.ceil(state.countdown / config.tickRate)}`;
  const points = state.score.left + state.score.right;
  const scorer = points > 0 ? otherPongSide(state.servingToward) : null;
  return [
    scorer === null ? undefined : t`${name(scorer)} scored`,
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
  const near = (side: PongSide) =>
    state.targetScore > 1 && state.score[side] === state.targetScore - 1;
  if (!near('left') && !near('right')) return undefined;
  if (near('left') && near('right')) return t`Match point`;
  const holder = near('left') ? 'left' : 'right';
  if (holder === scorer) return t`Match point`;
  return holder === own ? t`Your match point` : t`Match point: ${name(holder)}`;
}
