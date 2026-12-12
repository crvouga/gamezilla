import {
  LIGHT_CYCLES_RIDERS,
  lightCyclesConfig,
} from '@libs/light-cycles-shared-ts/light-cycles-config';
import {
  courseLayout,
  GATES,
  gateExit,
} from '@libs/light-cycles-shared-ts/light-cycles-course';
import { openCellIndex } from '@libs/light-cycles-shared-ts/light-cycles-space';
import type { LightCyclesState } from '@libs/light-cycles-shared-ts/light-cycles-state';
import { t } from '@lingui/core/macro';
import type {
  TrailCrash,
  TrailHeading,
  TrailOverlay,
  TrailRider,
  TrailRiderIndex,
} from '@pkgs/game-board-ui-client-ts/trail-arena';
import type { GameSimulationControls } from '@pkgs/turn-game-shared-ts/game-presentation';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';

const config = lightCyclesConfig();

export type LightCyclesSteering =
  | 'watching'
  | 'elsewhere'
  | 'away'
  | 'finished'
  | 'round-over'
  | 'crashed'
  | 'countdown'
  | 'riding';

export function riderName(seat: GameSide): string {
  return LIGHT_CYCLES_RIDERS[seat].name;
}

function riderIndex(index: number): TrailRiderIndex {
  if (index === 0 || index === 1 || index === 2 || index === 3) return index;
  throw new RangeError(
    `A Light Cycles arena shows up to four riders, got index ${index}`
  );
}

export function trailRiders(
  state: LightCyclesState,
  controlled: readonly GameSide[],
  turnPreview = true
): readonly TrailRider[] {
  return state.riders.map((rider, index) => ({
    index: riderIndex(index),
    x: rider.x,
    y: rider.y,
    heading: rider.heading,
    next: turnPreview ? (rider.turns[0] ?? rider.heading) : rider.heading,
    alive: rider.alive,
    mark: LIGHT_CYCLES_RIDERS[rider.seat].mark,
    controlSlot:
      rider.seat === controlled[0]
        ? 0
        : rider.seat === controlled[1]
          ? 1
          : null,
    label: LIGHT_CYCLES_RIDERS[rider.seat].name,
  }));
}

export function trailCrashes(state: LightCyclesState): readonly TrailCrash[] {
  return state.crashes.map((crash) => ({
    index: riderIndex(state.seats.indexOf(crash.seat)),
    x: crash.x,
    y: crash.y,
  }));
}

function directionText(heading: TrailHeading): string {
  return { up: t`up`, right: t`right`, down: t`down`, left: t`left` }[heading];
}

const STEP: Readonly<Record<TrailHeading, readonly [number, number]>> = {
  up: [0, -1],
  right: [1, 0],
  down: [0, 1],
  left: [-1, 0],
};
const LEFT_OF: Readonly<Record<TrailHeading, TrailHeading>> = {
  up: 'left',
  right: 'up',
  down: 'right',
  left: 'down',
};
const RIGHT_OF: Readonly<Record<TrailHeading, TrailHeading>> = {
  up: 'right',
  right: 'down',
  down: 'left',
  left: 'up',
};

export function roundLabel(state: LightCyclesState) {
  const parts = [t`Round ${state.round}`];
  switch (courseLayout(state)?.name) {
    case undefined:
      break;
    case 'islands':
      parts.push(t`Islands`);
      break;
    case 'switchbacks':
      parts.push(t`Switchbacks`);
      break;
    case 'vault':
      parts.push(t`Vault`);
      break;
  }
  if (
    state.overtime &&
    state.scores.some((score) => score >= state.targetScore)
  )
    parts.push(t`Overtime`);
  if (state.gates) parts.push(t`Gates`);
  return parts.join(' · ');
}

export function clearCells(
  state: LightCyclesState,
  x: number,
  y: number,
  heading: TrailHeading
): number {
  const [dx, dy] = STEP[heading];
  const longest = Math.max(state.width, state.height);
  let cell = { x, y };
  for (let count = 0; count < longest; count++) {
    cell = gateExit(state, { x: cell.x + dx, y: cell.y + dy });
    if (openCellIndex(state, cell) === null) return count;
  }
  return longest;
}

function roomText(
  state: LightCyclesState,
  x: number,
  y: number,
  heading: TrailHeading
) {
  const ahead = clearCells(state, x, y, heading);
  const left = clearCells(state, x, y, LEFT_OF[heading]);
  const right = clearCells(state, x, y, RIGHT_OF[heading]);
  return t`Free cells: ${ahead} ahead, ${left} to the left, ${right} to the right.`;
}

export function arenaDescription(
  state: LightCyclesState,
  controlled: readonly GameSide[] = []
): string {
  const size = t`Arena ${state.width} columns by ${state.height} rows.`;
  const riders = state.riders.map((rider) => {
    const name = riderName(rider.seat);
    const column = rider.x + 1;
    const row = rider.y + 1;
    if (!rider.alive)
      return t`${name} has crashed at column ${column}, row ${row}.`;
    const heading = directionText(rider.heading);
    const parts = [
      t`${name}: column ${column}, row ${row}, heading ${heading}.`,
    ];
    const next = rider.turns[0] ?? rider.heading;
    if (next !== rider.heading)
      parts.push(t`Next turn: ${directionText(next)}.`);
    if (controlled.includes(rider.seat))
      parts.push(roomText(state, rider.x, rider.y, rider.heading));
    return parts.join(' ');
  });
  const details = [size];
  if (state.overtime)
    details.push(
      t`Reach ${state.targetScore} wins and lead every rival by two. After ${state.maxRounds} rounds the highest score wins.`
    );
  if (state.circuit)
    details.push(
      t`Avoid the striped barriers. Their layout changes each round.`
    );
  if (state.gates)
    details.push(
      t`Gates connect opposite edges in rows ${GATES.row + 1} to ${GATES.row + GATES.length} and columns ${GATES.column + 1} to ${GATES.column + GATES.length}.`
    );
  return [...details, ...riders].join(' ');
}

function winnerText(winner: GameSide | 'draw'): string {
  return winner === 'draw'
    ? t`The round is drawn.`
    : t`${riderName(winner)} wins the round.`;
}

export function nextRoundSeconds(state: LightCyclesState): number {
  const ticks = config.roundOverTicks - state.phaseTick + config.countdownTicks;
  return Math.max(1, Math.ceil(ticks / config.tickRate));
}

export function awayOverlay(): TrailOverlay {
  return {
    title: t`Reconnecting`,
    detail: t`Steering is unavailable until the arena syncs.`,
  };
}

export function arenaOverlay(
  state: LightCyclesState
): TrailOverlay | undefined {
  if (state.phase === 'countdown')
    return {
      title: String(
        Math.max(
          1,
          Math.ceil((config.countdownTicks - state.phaseTick) / config.tickRate)
        )
      ),
      detail: roundLabel(state),
    };
  if (state.phase === 'round-over' && state.roundWinner !== null)
    return {
      title: winnerText(state.roundWinner),
      detail: t`Next round starts in ${nextRoundSeconds(state)} s.`,
    };
  if (state.phase === 'completed' && state.result !== null)
    return {
      title:
        state.result.winner === 'draw'
          ? t`The game is drawn.`
          : t`${riderName(state.result.winner)} wins the game.`,
    };
  return undefined;
}

export function steeringOf(
  state: LightCyclesState,
  controls: GameSimulationControls | undefined,
  side: GameSide | undefined
): LightCyclesSteering {
  if (controls?.stale || controls?.paused) return 'away';
  if (state.phase === 'completed') return 'finished';
  if (controls === undefined || side === undefined) return 'watching';
  if (controls.elsewhere?.includes(side) === true) return 'elsewhere';
  if (state.phase === 'round-over') return 'round-over';
  if (state.riders.find((rider) => rider.seat === side)?.alive !== true)
    return 'crashed';
  return state.phase === 'countdown' ? 'countdown' : 'riding';
}

export function steeringText(
  steering: LightCyclesSteering,
  side: GameSide | undefined
): string {
  const name = side === undefined ? '' : riderName(side);
  switch (steering) {
    case 'watching':
      return t`Watching. Only a rider's own person steers it.`;
    case 'elsewhere':
      return t`You ride ${name} from another of your devices.`;
    case 'away':
      return t`Reconnecting. Steering is unavailable until the arena syncs.`;
    case 'finished':
      return t`The Light Cycles game is finished.`;
    case 'round-over':
      return t`The round result is showing. The next round starts soon.`;
    case 'crashed':
      return t`${name} has crashed in this round. Watch until the next round.`;
    case 'countdown':
      return t`Get ready: a turn chosen now takes effect on ${name}'s first step.`;
    case 'riding':
      return t`You ride ${name}.`;
  }
}

function steeringBrief(steering: LightCyclesSteering, name: string): string {
  switch (steering) {
    case 'watching':
      return t`You're watching.`;
    case 'elsewhere':
      return t`You ride ${name} on another device.`;
    case 'away':
      return t`Reconnecting…`;
    case 'finished':
      return t`The game is finished.`;
    case 'round-over':
      return t`The next round starts soon.`;
    case 'crashed':
      return t`${name} is out until the next round.`;
    case 'countdown':
      return t`Get ready to ride ${name}.`;
    case 'riding':
      return t`You ride ${name}.`;
  }
}

function riderList(sides: readonly GameSide[]): string {
  const [first, second, ...rest] = sides.map(riderName);
  if (first === undefined || second === undefined) return first ?? '';
  if (rest.length > 0) return [first, second, ...rest].join(', ');
  return t`${first} and ${second}`;
}

function steeringPhrase(
  state: LightCyclesState,
  controls: GameSimulationControls | undefined
): string {
  const sides = controls?.sides ?? [];
  if (sides.length <= 1) {
    const own = sides[0] ?? controls?.elsewhere?.[0];
    const name = own === undefined ? '' : riderName(own);
    return steeringBrief(steeringOf(state, controls, own), name);
  }
  const kinds = sides.map((side) => steeringOf(state, controls, side));
  const [kind] = kinds;
  if (kind !== undefined && kinds.every((each) => each === kind))
    return steeringBrief(kind, riderList(sides));
  return sides
    .map((side, index) => {
      const name = riderName(side);
      const each = kinds[index] ?? 'riding';
      return each === 'crashed'
        ? t`${name} is out.`
        : steeringBrief(each, name);
    })
    .join(' ');
}

export function steeringLine(
  state: LightCyclesState,
  controls: GameSimulationControls | undefined
): string | null {
  if (state.phase === 'completed') return null;
  if (state.phase === 'round-over') {
    const result = arenaOverlay(state);
    return result === undefined
      ? null
      : [result.title, result.detail].filter(Boolean).join(' ');
  }
  return `${roundLabel(state)} · ${steeringPhrase(state, controls)}`;
}
