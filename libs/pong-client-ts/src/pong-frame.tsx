import { PONG_CONFIG } from '@libs/pong-shared-ts/pong-config';
import { pongPositionCodec } from '@libs/pong-shared-ts/pong-game';
import type { PongState } from '@libs/pong-shared-ts/pong-state';
import { t } from '@lingui/core/macro';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import {
  fixedPlayers,
  type GameFrame,
  type GameFrameBoardProps,
  type GameFrameBoardSession,
  standingsByScore,
} from '@pkgs/turn-game-shared-ts/game-frame';
import type { GameSimulationControls } from '@pkgs/turn-game-shared-ts/game-presentation';
import {
  type GameSide,
  TWO_PLAYER_SIDES,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import type { JSX } from '@solidjs/web';
import { createMemo } from 'solid-js';
import { pongStatus } from './pong-status';
import { matchGoal } from './pong-variant';

const PongBoard = deferredComponent(() => import('./pong-board'), 'PongBoard');

const paddle = (side: GameSide) => (side === 'white' ? 'left' : 'right');

function positionReader(): (position: string) => PongState | null {
  let latest: { position: string; state: PongState | null } | undefined;
  return (position) => {
    if (latest === undefined || latest.position !== position)
      latest = { position, state: pongPositionCodec.decode(position) };
    return latest.state;
  };
}

const readPosition = positionReader();

function points(position: string, side: GameSide): number {
  return readPosition(position)?.score[paddle(side)] ?? 0;
}

function target(position: string): number {
  return readPosition(position)?.targetScore ?? PONG_CONFIG.targetScore;
}

export function pongHeldLine(
  position: string,
  controls: GameSimulationControls | undefined
): string | null {
  if (controls === undefined || (!controls.stale && !controls.paused))
    return null;
  if (readPosition(position)?.phase === 'completed') return null;
  if (!controls.stale) return t`Paused while a player returns.`;
  return controls.sides.length > 1
    ? t`Reconnecting. The paddles move again when the game returns.`
    : t`Reconnecting. Your paddle moves again when the game returns.`;
}

export function pongSharedLine(
  position: string,
  controls: GameSimulationControls | undefined,
  wide: boolean
): string | null {
  if (controls === undefined || controls.sides.length < 2) return null;
  if (readPosition(position)?.phase === 'completed') return null;
  return wide
    ? t`Each player moves their own paddle: W and S the left, the arrow keys the right.`
    : t`Each player drags their own paddle up and down.`;
}

export function pongBoardOf(
  View: (props: GameFrameBoardProps) => JSX.Element
): (props: GameFrameBoardProps) => GameFrameBoardSession<JSX.Element> {
  return (props) => {
    const mode = useLayoutMode();
    const line = createMemo(
      () =>
        pongHeldLine(props.position, props.simulation) ??
        pongSharedLine(props.position, props.simulation, mode() === 'wide')
    );
    return { Board: () => View(props), actions: () => [], line };
  };
}

export const pongFrame: GameFrame<JSX.Element> = {
  drawOffers: false,
  players: fixedPlayers(2),
  options: [
    {
      kind: 'count',
      id: 'points-to-win',
      label: () => t`Points to win`,
      min: 1,
      max: 99,
      default: PONG_CONFIG.targetScore,
      read: target,
      encode: String,
    },
    {
      kind: 'choice',
      id: 'returns',
      label: () => t`Returns`,
      default: 'classic',
      options: [
        { value: 'classic', label: () => t`Classic` },
        { value: 'spin', label: () => t`Spin` },
      ],
      read: (position) =>
        readPosition(position)?.variant?.spin ? 'spin' : 'classic',
      encode: (value) => `returns=${value}`,
    },
    {
      kind: 'choice',
      id: 'scoring',
      label: () => t`Scoring`,
      default: 'classic',
      options: [
        { value: 'classic', label: () => t`Straight` },
        { value: 'deuce', label: () => t`Win by two` },
        { value: 'rally', label: () => t`Rally bonus` },
      ],
      read: (position) => readPosition(position)?.variant?.scoring ?? 'classic',
      encode: (value) => `scoring=${value}`,
    },
  ],
  target: (position) => {
    const state = readPosition(position);
    return state ? matchGoal(state) : t`First to ${target(position)}`;
  },
  seats: {
    look: (side) => ({ color: side === 'white' ? 1 : 2 }),
    stat: (position, side) => ({
      label: t`Points`,
      value: String(points(position, side)),
    }),
    facts: () => [],
    out: () => false,
  },
  createBoard: pongBoardOf(PongBoard),
  turnStatus: (position, viewer) => {
    const state = readPosition(position);
    if (state === null) return t`This game can't be shown on this device.`;
    if (state.phase === 'completed') return pongStatus(state, undefined);
    if (viewer === null) return t`Watching the rally.`;
    return viewer === 'white'
      ? t`You play the left paddle.`
      : t`You play the right paddle.`;
  },
  result: (position, winner) => ({
    scoreLabel: t`Points`,
    standings: standingsByScore({
      winner,
      sides: TWO_PLAYER_SIDES,
      score: (side) => points(position, side),
      best: 'highest',
    }),
  }),
};
