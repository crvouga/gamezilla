import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  type Card,
  DECK,
  distinctCards,
  parseCards,
  sortCards,
} from './hearts-cards';
import { HEARTS_SIDES, type Seat, seatAt } from './hearts-position';
import { RememberedReads } from './hearts-read-cache';

export type Shuffler = readonly [number, number, number, number];
export type HeartsHidden = {
  readonly shuffler: Shuffler;
  readonly hands: readonly (readonly Card[])[];
};

const WORD = /^(0|[1-9][0-9]{0,9})$/;
const MAX_WORD = 0xffffffff;

function readShuffler(text: string): Shuffler | null {
  const words = text.split('.');
  if (words.length !== 4 || !words.every((word) => WORD.test(word)))
    return null;
  const [a = 0, b = 0, c = 0, d = 0] = words.map(Number);
  const state: Shuffler = [a, b, c, d];
  if (state.some((word) => word > MAX_WORD) || state.every((w) => w === 0))
    return null;
  return state;
}

function readHands(parts: readonly string[]): Card[][] | null {
  const hands: Card[][] = [];
  for (const part of parts) {
    const hand = parseCards(part);
    if (hand === null) return null;
    hands.push(hand);
  }
  return hands;
}

const READS = new RememberedReads((text): HeartsHidden | null => {
  const parts = text.split('|');
  if (parts.length !== 5) return null;
  const shuffler = readShuffler(present(parts[0], 'parts[0]'));
  if (shuffler === null) return null;
  const hands = readHands(parts.slice(1));
  if (hands === null) return null;
  if (!distinctCards(hands.flat())) return null;
  return { shuffler, hands };
});

export function readHidden(text: string): HeartsHidden | null {
  return READS.read(text);
}

function readsBack(hidden: HeartsHidden): boolean {
  return (
    hidden.hands.length === 4 &&
    distinctCards(hidden.hands.flat()) &&
    hidden.shuffler.every(
      (word) => Number.isInteger(word) && word >= 0 && word <= MAX_WORD
    ) &&
    hidden.shuffler.some((word) => word !== 0)
  );
}

export function writeHidden(hidden: HeartsHidden): string {
  const hands = hidden.hands.map(sortCards);
  const [a, b, c, d] = hidden.shuffler;
  const text = [
    [a, b, c, d].join('.'),
    ...hands.map((hand) => hand.join('')),
  ].join('|');
  if (readsBack(hidden))
    READS.remember(text, { shuffler: [a, b, c, d], hands });
  return text;
}

const rotl = (x: number, k: number): number =>
  ((x << k) | (x >>> (32 - k))) >>> 0;

function next(state: Shuffler): {
  readonly state: Shuffler;
  readonly value: number;
} {
  const [a, b, c, d] = state;
  const result = Math.imul(rotl(Math.imul(b, 5) >>> 0, 7), 9) >>> 0;
  const t = (b << 9) >>> 0;
  let c2 = (c ^ a) >>> 0;
  let d2 = (d ^ b) >>> 0;
  const b2 = (b ^ c2) >>> 0;
  const a2 = (a ^ d2) >>> 0;
  c2 = (c2 ^ t) >>> 0;
  d2 = rotl(d2, 11);
  return { state: [a2, b2, c2, d2], value: result / 4294967296 };
}

export function shufflerFrom(words: readonly number[]): Shuffler {
  const [a = 0, b = 0, c = 0, d = 0] = words;
  const state: Shuffler = [a >>> 0, b >>> 0, c >>> 0, d >>> 0];
  return state.every((word) => word === 0) ? [1, 0, 0, 0] : state;
}

export function shuffleDeck(random: () => number): Card[] {
  const deck = [...DECK];
  for (let at = deck.length - 1; at > 0; at -= 1) {
    const pick = Math.min(at, Math.floor(random() * (at + 1)));
    [deck[at], deck[pick]] = [
      present(deck[pick], 'deck[pick]'),
      present(deck[at], 'deck[at]'),
    ];
  }
  return deck;
}

export function handsOf(deck: readonly Card[]): Card[][] {
  return HEARTS_SIDES.map((_, seat) => [
    ...deck.slice(seat * 13, seat * 13 + 13),
  ]);
}

export function dealFrom(shuffler: Shuffler): HeartsHidden {
  let state = shuffler;
  const deck = shuffleDeck(() => {
    const drawn = next(state);
    state = drawn.state;
    return drawn.value;
  });
  return { shuffler: state, hands: handsOf(deck) };
}

export function twoOfClubsSeat(hidden: HeartsHidden): Seat {
  const seat = seatAt(hidden.hands.findIndex((hand) => hand.includes('2C')));
  if (seat === undefined) throw new Error('every deal holds the two of clubs');
  return seat;
}
