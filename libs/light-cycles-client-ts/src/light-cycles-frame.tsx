import {
  LIGHT_CYCLES_CONFIG,
  LIGHT_CYCLES_RIDERS,
  LIGHT_CYCLES_SEATS,
  type LightCyclesRiderCount,
} from '@libs/light-cycles-shared-ts/light-cycles-config';
import {
  lightCyclesDuelShared,
  lightCyclesQuadShared,
  lightCyclesTrioShared,
} from '@libs/light-cycles-shared-ts/light-cycles-game';
import type { LightCyclesState } from '@libs/light-cycles-shared-ts/light-cycles-state';
import { t } from '@lingui/core/macro';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { useSpaceSessionStatus } from '@pkgs/space-ui-client-ts/space-shell';
import {
  type FrameBoardPaint,
  type GameFrame,
  type GameFrameAction,
  type GameFrameBoardProps,
  type GameFrameBoardSession,
  standingsByScore,
} from '@pkgs/turn-game-shared-ts/game-frame';
import type { GameSimulationControls } from '@pkgs/turn-game-shared-ts/game-presentation';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { type JSX } from '@solidjs/web';
import { createMemo, merge } from 'solid-js';
import { decodeLightCycles } from './light-cycles-decode';
import { roundLabel, steeringLine } from './light-cycles-view';

const LightCyclesBoardView = deferredComponent(
  () => import('./light-cycles-board-view'),
  'LightCyclesBoardView'
);

type PositionReader = (position: string) => LightCyclesState | null;

const RIDER_COLORS: Readonly<Record<GameSide, FrameBoardPaint>> = {
  white: 'trail-one',
  black: 'trail-two',
  red: 'trail-three',
  blue: 'trail-four',
};

function roundWins(state: LightCyclesState | null, side: GameSide): number {
  if (state === null) return 0;
  return state.scores[state.seats.indexOf(side)] ?? 0;
}

function arenaStatus(state: LightCyclesState): string {
  return roundLabel(state);
}

function rideHere(
  controls: GameSimulationControls | undefined
): GameFrameAction[] {
  const claim = controls?.claim;
  const own = controls?.sides[0] ?? controls?.elsewhere?.[0];
  if (claim === undefined || own === undefined) return [];
  if (controls?.elsewhere?.includes(own) !== true) return [];
  return [
    {
      id: 'ride-here',
      placement: 'session',
      label: t`Ride from this device`,
      icon: 'play',
      enabled: true,
      run: () => claim(),
    },
  ];
}

function roomBoard(source: GameFrameBoardProps) {
  const room = useSpaceSessionStatus();
  if (!room) return source;
  const waiting = () => room.paused === true && source.simulation !== undefined;
  const position = createMemo<string>((last) =>
    waiting() && last !== undefined ? last : source.position
  );
  return merge(source, {
    get position() {
      return position();
    },
    get simulation() {
      const controls = source.simulation;
      if (!waiting() || !controls) return controls;
      return { ...controls, paused: true, sides: [] };
    },
  });
}

function lightCyclesBoard(
  source: GameFrameBoardProps,
  readPosition: PositionReader
): GameFrameBoardSession<JSX.Element> {
  const props = roomBoard(source);
  const line = createMemo(() => {
    if (props.simulation?.paused || props.simulation?.stale)
      return props.viewer
        ? t`${LIGHT_CYCLES_RIDERS[props.viewer].name} · Reconnecting…`
        : t`Reconnecting…`;
    const state = readPosition(props.position);
    return state === null ? null : steeringLine(state, props.simulation);
  });
  return {
    Board: () => LightCyclesBoardView(props),
    actions: () => (props.simulation?.paused ? [] : rideHere(props.simulation)),
    line,
  };
}

function positionReader(): PositionReader {
  let latest: { position: string; state: LightCyclesState | null } | undefined;
  return (position: string): LightCyclesState | null => {
    if (latest === undefined || latest.position !== position)
      latest = { position, state: decodeLightCycles(position) };
    return latest.state;
  };
}

function lightCyclesPlayers(
  count: LightCyclesRiderCount
): GameFrame<JSX.Element>['players'] {
  return {
    min: 2,
    max: 4,
    default: count,
    modes: {
      2: lightCyclesDuelShared.id,
      3: lightCyclesTrioShared.id,
      4: lightCyclesQuadShared.id,
    },
  };
}

function lightCyclesOptions(
  readPosition: PositionReader
): GameFrame<JSX.Element>['options'] {
  return [
    {
      kind: 'count',
      id: 'target-score',
      label: () => t`Round wins to win`,
      min: 1,
      max: 9,
      default: LIGHT_CYCLES_CONFIG.targetScore,
      read: (position) =>
        readPosition(position)?.targetScore ?? LIGHT_CYCLES_CONFIG.targetScore,
      encode: String,
    },
    {
      kind: 'choice',
      id: 'finish',
      label: () => t`Match rule`,
      default: 'standard',
      options: [
        { value: 'standard', label: () => t`First to target` },
        { value: 'overtime', label: () => t`Win by two` },
      ],
      read: (position) =>
        readPosition(position)?.overtime ? 'overtime' : 'standard',
      encode: String,
    },
    {
      kind: 'choice',
      id: 'arena',
      label: () => t`Arena`,
      default: 'open',
      options: [
        { value: 'open', label: () => t`Open grid` },
        { value: 'circuit', label: () => t`Circuit · rotating barriers` },
      ],
      read: (position) =>
        readPosition(position)?.circuit ? 'circuit' : 'open',
      encode: String,
    },
    {
      kind: 'choice',
      id: 'edges',
      label: () => t`Edges`,
      default: 'walls',
      options: [
        { value: 'walls', label: () => t`Solid walls` },
        { value: 'gates', label: () => t`Gates · cross to opposite edge` },
      ],
      read: (position) => (readPosition(position)?.gates ? 'gates' : 'walls'),
      encode: String,
    },
  ];
}

function lightCyclesSeats(
  readPosition: PositionReader
): GameFrame<JSX.Element>['seats'] {
  return {
    look: (side) => ({
      color: RIDER_COLORS[side],
      mark: LIGHT_CYCLES_RIDERS[side].mark,
    }),
    stat: (position, side) => ({
      label: t`Wins`,
      value: String(roundWins(readPosition(position), side)),
    }),
    facts: () => [],
    out: (position, side) => {
      const state = readPosition(position);
      return (
        state !== null &&
        state.phase !== 'completed' &&
        state.riders.find((rider) => rider.seat === side)?.alive === false
      );
    },
  };
}

export function lightCyclesFrame(
  count: LightCyclesRiderCount
): GameFrame<JSX.Element> {
  const sides = LIGHT_CYCLES_SEATS[count];
  const readPosition = positionReader();
  return {
    compactInset: 'narrowest',
    drawOffers: false,
    players: lightCyclesPlayers(count),
    options: lightCyclesOptions(readPosition),
    seats: lightCyclesSeats(readPosition),
    target: (position) => {
      const state = readPosition(position);
      return state?.overtime
        ? t`${state.targetScore} wins · lead by two`
        : t`First to ${state?.targetScore ?? LIGHT_CYCLES_CONFIG.targetScore}`;
    },
    createBoard: (props) => lightCyclesBoard(props, readPosition),
    turnStatus: (position) => {
      const state = readPosition(position);
      return state === null ? null : arenaStatus(state);
    },
    result: (position, winner) => {
      const state = readPosition(position);
      return {
        scoreLabel: t`Round wins`,
        standings: standingsByScore({
          winner,
          sides,
          score: (side) => roundWins(state, side),
          best: 'highest',
        }),
      };
    },
  };
}
