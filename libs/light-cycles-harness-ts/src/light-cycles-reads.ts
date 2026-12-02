import { gameSessionSeatName } from '@libs/game-session-harness-ts/game-session-reads';
import { readGameSessionScreen } from '@libs/game-session-harness-ts/game-session-screen';
import { actorUi } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  LIGHT_CYCLES_RIDER_NAMES,
  type LightCyclesRiderName,
  lightCyclesBoard,
  lightCyclesBoardShown,
  lightCyclesRider,
} from './light-cycles-board-view';
import { everyoneSeeing, lightCyclesObserver } from './light-cycles-lineup';

const SEATS = ['white', 'black', 'red', 'blue'] as const;

export async function riderShown(
  s: ProductHarness,
  rider: LightCyclesRiderName,
  actor?: string
) {
  return lightCyclesRider(s, rider, actor ?? lightCyclesObserver(s));
}

export async function steeringShown(
  s: ProductHarness,
  actor: string,
  rider: LightCyclesRiderName
): Promise<{ readonly offered: boolean; readonly status: string }> {
  const board = await lightCyclesBoard(s, actor);
  if (board === null) return { offered: false, status: 'none' };
  const seat = present(
    SEATS[LIGHT_CYCLES_RIDER_NAMES.indexOf(rider)],
    'SEATS[LIGHT_CYCLES_RIDER_NAMES.indexOf(rider)]'
  );
  const pad = (await actorUi(s, actor)).get(`${board.board}-${seat}-pad-up`);
  const offered =
    (await pad.isVisible()) && (await pad.attribute('disabled')) === null;
  return { offered, status: board.steering };
}

export async function seatShown(
  s: ProductHarness,
  actor: string,
  rider: LightCyclesRiderName
): Promise<{ readonly kind: string; readonly person: string } | null> {
  const game = (await readGameSessionScreen(s, actor))?.current;
  if (game == null) return null;
  return game[
    present(
      SEATS[LIGHT_CYCLES_RIDER_NAMES.indexOf(rider)],
      'SEATS[LIGHT_CYCLES_RIDER_NAMES.indexOf(rider)]'
    )
  ];
}

export async function gameSessionStatusShown(
  s: ProductHarness,
  actor: string
): Promise<string> {
  return (await readGameSessionScreen(s, actor))?.current?.status ?? 'none';
}

export async function arenaShown(s: ProductHarness, actor?: string) {
  return lightCyclesBoardShown(s, actor ?? lightCyclesObserver(s));
}

export async function roundWinsShown(
  s: ProductHarness,
  actor?: string
): Promise<Partial<Record<LightCyclesRiderName, number>>> {
  const board = await arenaShown(s, actor);
  return Object.fromEntries(
    board.riders.map((rider) => [rider.name, rider.score])
  );
}

export async function bannersShown(s: ProductHarness): Promise<string[]> {
  const shown: string[] = [];
  for (const person of await everyoneSeeing(s))
    shown.push((await lightCyclesBoardShown(s, person)).overlay);
  return shown;
}

export async function gameSeenBy(s: ProductHarness, actor: string) {
  const board = await lightCyclesBoardShown(s, actor);
  return {
    round: board.round,
    phase: board.phase,
    targetScore: board.targetScore,
    banner: board.overlay,
    crashes: board.crashes,
    riders: board.riders.map(({ steeredHere: _here, ...rider }) => rider),
  };
}

export async function gamesSeenBy(
  s: ProductHarness,
  first: string,
  second: string
) {
  return [await gameSeenBy(s, first), await gameSeenBy(s, second)] as const;
}

export async function botShown(
  s: ProductHarness,
  actor: string,
  rider: LightCyclesRiderName
): Promise<{ readonly bot: boolean; readonly level: string | null }> {
  const side = present(
    SEATS[LIGHT_CYCLES_RIDER_NAMES.indexOf(rider)],
    'SEATS[LIGHT_CYCLES_RIDER_NAMES.indexOf(rider)]'
  );
  const text = (await gameSessionSeatName(s, actor, side)) ?? '';
  const level = text.match(/\((easy|medium|hard)\)/)?.[1] ?? null;
  return { bot: text.startsWith('Bot'), level };
}

export async function identityShown(
  s: ProductHarness,
  actor: string
): Promise<string> {
  const me = (await readGameSessionScreen(s, actor))?.me;
  if (me === undefined) throw new Error(`${actor} sees no game session`);
  return me;
}
