import { present } from '@pkgs/assert-root-shared-ts/present';
import type { HeartsFormat } from './hearts-position';
export const SUITS = ['C', 'D', 'S', 'H'] as const;
export type Suit = (typeof SUITS)[number];
export const RANKS = [
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  'T',
  'J',
  'Q',
  'K',
  'A',
] as const;
export type Rank = (typeof RANKS)[number];
export type Card = `${Rank}${Suit}`;

export const DECK: readonly Card[] = SUITS.flatMap((suit) =>
  RANKS.map((rank): Card => `${rank}${suit}`)
);
export const TWO_OF_CLUBS: Card = '2C';
export const QUEEN_OF_SPADES: Card = 'QS';
export const DEAL_POINTS = 26;

const CODES = 128;

function indexByCode(symbols: readonly string[]): readonly number[] {
  const at = new Array<number>(CODES).fill(-1);
  for (const [index, symbol] of symbols.entries())
    at[symbol.charCodeAt(0)] = index;
  return at;
}

const RANK_AT = indexByCode(RANKS);
const SUIT_AT = indexByCode(SUITS);

function rankAt(text: string): number {
  return RANK_AT[text.charCodeAt(0)] ?? -1;
}

function suitAt(text: string): number {
  return SUIT_AT[text.charCodeAt(1)] ?? -1;
}

function cardAt(text: string, at: number): Card | undefined {
  const rank = RANK_AT[text.charCodeAt(at)] ?? -1;
  const suit = SUIT_AT[text.charCodeAt(at + 1)] ?? -1;
  return rank < 0 || suit < 0 ? undefined : DECK[suit * RANKS.length + rank];
}

export function isCard(value: string): value is Card {
  return value.length === 2 && cardAt(value, 0) !== undefined;
}

export function suitOf(card: Card): Suit {
  return present(SUITS[suitAt(card)], 'the suit of a card');
}

export function rankOf(card: Card): number {
  return rankAt(card);
}

function deckIndex(card: Card): number {
  return suitAt(card) * RANKS.length + rankAt(card);
}

export function dealPoints(format: HeartsFormat = 'classic'): number {
  return format === 'spot' ? 129 : DEAL_POINTS;
}

export function cardPoints(
  card: Card,
  format: HeartsFormat = 'classic'
): number {
  if (format === 'spot')
    return card === QUEEN_OF_SPADES
      ? 25
      : suitOf(card) === 'H'
        ? rankOf(card) + 2
        : 0;
  if (card === QUEEN_OF_SPADES) return 13;
  return suitOf(card) === 'H' ? 1 : 0;
}

function inDeckOrder(cards: readonly Card[]): boolean {
  for (let at = 1; at < cards.length; at += 1)
    if (
      deckIndex(present(cards[at], 'a card')) <
      deckIndex(present(cards[at - 1], 'a card'))
    )
      return false;
  return true;
}

export function sortCards(cards: readonly Card[]): Card[] {
  if (inDeckOrder(cards)) return [...cards];
  return [...cards].sort((a, b) => deckIndex(a) - deckIndex(b));
}

export function parseCards(text: string): Card[] | null {
  if (text.length % 2 !== 0) return null;
  const cards: Card[] = [];
  const seen = new Uint8Array(DECK.length);
  for (let at = 0; at < text.length; at += 2) {
    const card = cardAt(text, at);
    if (card === undefined || seen[deckIndex(card)] === 1) return null;
    seen[deckIndex(card)] = 1;
    cards.push(card);
  }
  return cards;
}

export function distinctCards(cards: readonly Card[]): boolean {
  const seen = new Uint8Array(DECK.length);
  for (const card of cards) {
    if (seen[deckIndex(card)] === 1) return false;
    seen[deckIndex(card)] = 1;
  }
  return true;
}

export function writeCards(cards: readonly Card[]): string {
  return sortCards(cards).join('');
}

const SUIT_SYMBOLS: Readonly<Record<Suit, string>> = {
  C: '♣',
  D: '♦',
  S: '♠',
  H: '♥',
};

export function cardLabel(card: Card): string {
  const rank = card[0] === 'T' ? '10' : present(card[0], 'card[0]');
  return `${rank}${SUIT_SYMBOLS[suitOf(card)]}`;
}
