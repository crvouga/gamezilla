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
  standingsByScore,
} from '@pkgs/turn-game-shared-ts/game-frame';
import { GAME_SIDES } from '@pkgs/turn-game-shared-ts/game-rules';
import type { JSX } from '@solidjs/web';
import { passHeading } from './hearts-copy';
import { tableCenter } from './hearts-table-view';

const HeartsBoard = deferredComponent(
  () => import('./hearts-board'),
  'HeartsBoard'
);

const SEAT_COLORS: readonly FramePlayerColor[] = [1, 2, 3, 4];

export const heartsFrame: GameFrame<JSX.Element> = {
  drawOffers: false,
  boardSeats: true,
  boardWorkspace: true,
  players: fixedPlayers(4),
  options: [
    {
      kind: 'choice',
      id: 'format',
      label: () => t`Table rules`,
      default: 'classic',
      options: [
        { value: 'classic', label: () => t`Classic · 100` },
        { value: 'single', label: () => t`One deal` },
        { value: 'spot', label: () => t`Spot · 500` },
      ],
      read: (position) => decodeHearts(position)?.format ?? 'classic',
      encode: (value) => value,
    },
  ],
  target: (text) => {
    const format = decodeHearts(text)?.format;
    if (format === 'single') return t`One deal · Lowest score wins`;
    if (format === 'spot')
      return t`Spot · Hearts 2–14 · Queen of spades 25 · Play to 500`;
    return t`Classic · Play to 100`;
  },
  seats: {
    look: (side) => ({ color: SEAT_COLORS[GAME_SIDES.indexOf(side)] ?? 1 }),
    stat: (position, side) => {
      const score = decodeHearts(position)?.scores[seatOfSide(side)];
      return score === undefined
        ? null
        : { label: t`Score`, value: String(score) };
    },
    facts: () => [],
    out: () => false,
  },
  createBoard: boardOnly(HeartsBoard),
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
