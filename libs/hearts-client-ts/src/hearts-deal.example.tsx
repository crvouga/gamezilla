import { type Card, writeCards } from '@libs/hearts-shared-ts/hearts-cards';
import { twoOfClubsSeat } from '@libs/hearts-shared-ts/hearts-hidden';
import {
  type HeartsPosition,
  sideOfSeat,
} from '@libs/hearts-shared-ts/hearts-position';
import { legalCards, seatToPlay } from '@libs/hearts-shared-ts/hearts-tricks';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { journeyDeal } from './hearts-pass-journey.example';

export const DEAL = journeyDeal;
export const LEADER = twoOfClubsSeat(DEAL);

export function heldBy(
  hands: readonly (readonly Card[])[],
  seat: number
): readonly Card[] {
  return hands[seat] ?? [];
}

export function playing(count: number): {
  readonly position: HeartsPosition;
  readonly hands: readonly (readonly Card[])[];
} {
  let position: HeartsPosition = {
    deal: 4,
    phase: 'play',
    scores: [12, 30, 8, 28],
    lead: LEADER,
    plays: [],
    last: [0, 13, 0, 13],
  };
  const hands = DEAL.hands.map((hand) => [...hand]);
  for (let n = 0; n < count; n++) {
    const seat = seatToPlay(position);
    const card =
      seat === null
        ? undefined
        : legalCards(position, seat, heldBy(hands, seat))[0];
    if (seat === null || card === undefined) throw new Error('No card to play');
    hands[seat] = heldBy(hands, seat).filter((held) => held !== card);
    position = { ...position, plays: [...position.plays, card] };
  }
  return { position, hands };
}

export function seatToMove(table: ReturnType<typeof playing>): {
  readonly side: GameSide;
  readonly hand: string;
} {
  const seat = seatToPlay(table.position);
  if (seat === null) throw new Error('Nobody is to play');
  return {
    side: sideOfSeat(seat),
    hand: writeCards(heldBy(table.hands, seat)),
  };
}
