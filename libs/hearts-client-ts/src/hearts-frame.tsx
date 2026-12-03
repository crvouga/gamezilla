import {
  decodeHearts,
  passDirection,
  seatOfSide,
} from '@libs/hearts-shared-ts/hearts-position';
import { t } from '@lingui/core/macro';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import {
  boardOnly,
  type FramePlayerColor,
  fixedPlayers,
  type GameFrame,
  type GameOutlineStep,
  standingsByScore,
} from '@pkgs/turn-game-shared-ts/game-frame';
import { GAME_SIDES } from '@pkgs/turn-game-shared-ts/game-rules';
import type { JSX } from '@solidjs/web';
import { heartsSeatName, passHeading, passPlan } from './hearts-copy';
import { tableCenter } from './hearts-table-view';

const HeartsBoard = deferredComponent(
  () => import('./hearts-board'),
  'HeartsBoard'
);

const SEAT_COLORS: readonly FramePlayerColor[] = [1, 2, 3, 4];

export function heartsOutline(position: string): readonly GameOutlineStep[] {
  const decoded = decodeHearts(position);
  if (decoded === null || decoded.phase === 'done') return [];
  const first = Math.floor((decoded.deal - 1) / 4) * 4 + 1;
  return [0, 1, 2, 3].map((offset) => {
    const deal = first + offset;
    return {
      label: t`Deal ${deal}`,
      detail: passPlan(passDirection(deal)),
      current: deal === decoded.deal,
    };
  });
}

export const heartsFrame: GameFrame<JSX.Element> = {
  drawOffers: false,
  boardSeats: true,
  boardWorkspace: true,
  players: fixedPlayers(4),
  options: [],
  seats: {
    look: (side) => ({ color: SEAT_COLORS[GAME_SIDES.indexOf(side)] ?? 1 }),
    stat: () => null,
    facts: (_position, side) => [heartsSeatName(side)],
    out: () => false,
  },
  createBoard: boardOnly(HeartsBoard),
  outline: heartsOutline,
  turnStatus: (position, viewer, committed, nameOf) => {
    const decoded = decodeHearts(position);
    return decoded?.phase === 'pass'
      ? passHeading(passDirection(decoded.deal), false)
      : tableCenter(
          {
            position,
            committed,
            commitment:
              viewer !== null && committed.includes(viewer) ? '' : null,
          },
          viewer,
          nameOf
        ) || null;
  },
  result: (position, winner) => {
    const scores = decodeHearts(position)?.scores ?? [];
    return {
      scoreLabel: t`Score`,
      standings: standingsByScore({
        winner,
        sides: GAME_SIDES,
        score: (side) => scores[seatOfSide(side)] ?? 0,
        best: 'lowest',
      }),
    };
  },
};
