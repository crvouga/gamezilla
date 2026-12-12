import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  type Card,
  cardPoints,
  dealPoints,
  QUEEN_OF_SPADES,
  rankOf,
  suitOf,
} from './hearts-cards';
import {
  type HeartsFormat,
  type HeartsPosition,
  type Seat,
  seatAfter,
  targetScore,
} from './hearts-position';

export type Trick = {
  readonly leader: Seat;
  readonly cards: readonly Card[];
};

function bestOf(cards: readonly Card[], start: number, end: number): number {
  const led = suitOf(present(cards[start], 'the card that leads a trick'));
  let best = start;
  let bestRank = -1;
  for (let at = start; at < end; at += 1) {
    const card = present(cards[at], 'a card of the trick');
    if (suitOf(card) === led && rankOf(card) > bestRank) {
      best = at;
      bestRank = rankOf(card);
    }
  }
  return best - start;
}

export function trickWinner(trick: Trick): Seat {
  return seatAfter(trick.leader, bestOf(trick.cards, 0, trick.cards.length));
}

function leaderAfter(plays: readonly Card[], lead: Seat, upTo: number): Seat {
  let leader = lead;
  for (let at = 0; at <= upTo - 4; at += 4)
    leader = seatAfter(leader, bestOf(plays, at, at + 4));
  return leader;
}

export function tricksOf(position: HeartsPosition): readonly Trick[] {
  if (position.lead === null) return [];
  const tricks: Trick[] = [];
  let leader: Seat = position.lead;
  for (let at = 0; at < position.plays.length; at += 4) {
    const trick = { leader, cards: position.plays.slice(at, at + 4) };
    tricks.push(trick);
    if (trick.cards.length === 4) leader = trickWinner(trick);
  }
  return tricks;
}

export function currentTrick(position: HeartsPosition): Trick | undefined {
  if (position.lead === null || position.plays.length === 0) return undefined;
  const start = Math.floor((position.plays.length - 1) / 4) * 4;
  return {
    leader: leaderAfter(position.plays, position.lead, start),
    cards: position.plays.slice(start, start + 4),
  };
}

export function seatsOfPlays(position: HeartsPosition): readonly Seat[] {
  return tricksOf(position).flatMap((trick) =>
    trick.cards.map((_, index) => seatAfter(trick.leader, index))
  );
}

export function playedBy(position: HeartsPosition, seat: Seat): Card[] {
  const seats = seatsOfPlays(position);
  return position.plays.filter((_, index) => seats[index] === seat);
}

const SEATS_TO_PLAY = new WeakMap<HeartsPosition, Seat | null>();

function findSeatToPlay(position: HeartsPosition): Seat | null {
  if (position.phase !== 'play' || position.lead === null) return null;
  const inTrick = position.plays.length % 4;
  const leader = leaderAfter(
    position.plays,
    position.lead,
    position.plays.length - inTrick
  );
  return seatAfter(leader, inTrick);
}

export function seatToPlay(position: HeartsPosition): Seat | null {
  const known = SEATS_TO_PLAY.get(position);
  if (known !== undefined) return known;
  const seat = findSeatToPlay(position);
  SEATS_TO_PLAY.set(position, seat);
  return seat;
}

export function heartsBroken(position: HeartsPosition): boolean {
  return position.plays.some((card) => suitOf(card) === 'H');
}

export function takenPoints(position: HeartsPosition): number[] {
  const taken = [0, 0, 0, 0];
  for (const trick of tricksOf(position))
    if (trick.cards.length === 4) {
      const winner = trickWinner(trick);
      const points = trick.cards.reduce(
        (sum, card) => sum + cardPoints(card, position.format),
        0
      );
      taken[winner] = present(taken[winner], 'taken[winner]') + points;
    }
  return taken;
}

export function dealScores(
  taken: readonly number[],
  format?: HeartsFormat
): number[] {
  const total = dealPoints(format);
  const shooter = taken.indexOf(total);
  return shooter < 0
    ? [...taken]
    : taken.map((_, seat) => (seat === shooter ? 0 : total));
}

export function matchOver(
  scores: readonly number[],
  format?: HeartsFormat
): boolean {
  return (
    format === 'single' || scores.some((score) => score >= targetScore(format))
  );
}

export function lowestSeats(scores: readonly number[]): readonly Seat[] {
  const lowest = Math.min(...scores);
  return ([0, 1, 2, 3] as const).filter((seat) => scores[seat] === lowest);
}

export function legalCards(
  position: HeartsPosition,
  seat: Seat,
  hand: readonly Card[]
): Card[] {
  if (seatToPlay(position) !== seat) return [];
  const inTrick = position.plays.length % 4;
  const firstTrick = position.plays.length < 4;
  if (inTrick === 0) {
    if (firstTrick) return hand.filter((card) => card === '2C');
    const leads = heartsBroken(position)
      ? [...hand]
      : hand.filter((card) => suitOf(card) !== 'H');
    return leads.length > 0 ? leads : [...hand];
  }
  const led = suitOf(
    present(
      position.plays[position.plays.length - inTrick],
      'position.plays[position.plays.length - inTrick]'
    )
  );
  const following = hand.filter((card) => suitOf(card) === led);
  if (following.length > 0) return following;
  if (!firstTrick) return [...hand];
  const safe = hand.filter(
    (card) => suitOf(card) !== 'H' && card !== QUEEN_OF_SPADES
  );
  return safe.length > 0 ? safe : [...hand];
}

export type CardRefusal =
  | 'not your turn'
  | 'not your card'
  | 'lead the two of clubs'
  | 'follow suit'
  | 'no points on the first trick'
  | 'hearts not broken';

export function cardRefusal(
  position: HeartsPosition,
  seat: Seat,
  hand: readonly Card[],
  card: Card
): CardRefusal | null {
  if (seatToPlay(position) !== seat) return 'not your turn';
  if (!hand.includes(card)) return 'not your card';
  if (legalCards(position, seat, hand).includes(card)) return null;
  const inTrick = position.plays.length % 4;
  if (position.plays.length === 0) return 'lead the two of clubs';
  if (inTrick === 0) return 'hearts not broken';
  const led = suitOf(
    present(
      position.plays[position.plays.length - inTrick],
      'position.plays[position.plays.length - inTrick]'
    )
  );
  return hand.some((held) => suitOf(held) === led)
    ? 'follow suit'
    : 'no points on the first trick';
}
