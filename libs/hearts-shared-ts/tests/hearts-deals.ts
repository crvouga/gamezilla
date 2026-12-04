import { encodeHearts } from '@libs/hearts-shared-ts/hearts-position';
import { present } from '@pkgs/assert-root-shared-ts/present';

const RANKS = '23456789TJQKA';
const suit = (letter: string): string =>
  [...RANKS].map((rank) => `${rank}${letter}`).join('');

export const SUITS_HANDS = {
  white: suit('C'),
  black: suit('D'),
  red: suit('S'),
  blue: suit('H'),
} as const;
export const SUITS_DEAL = `1.2.3.4|${SUITS_HANDS.white}|${SUITS_HANDS.black}|${SUITS_HANDS.red}|${SUITS_HANDS.blue}`;

export function cardsOf(suitLetter: string, ranks: string): string[] {
  return [...ranks].map((rank) => `${rank}${suitLetter}`);
}

export function holdDealStart(scores: readonly number[]): string {
  return encodeHearts({
    deal: 4,
    phase: 'play',
    scores,
    lead: 0,
    plays: [],
    last: [0, 0, 0, 0],
  });
}

export function suitsDealPlays(): string[] {
  const plays: string[] = [];
  for (let trick = 0; trick < 13; trick += 1)
    for (const letter of ['C', 'D', 'S', 'H'])
      plays.push(`${present(RANKS[trick], 'RANKS[trick]')}${letter}`);
  return plays;
}
