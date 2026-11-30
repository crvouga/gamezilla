import { type Card, DECK, parseCards, writeCards } from './hearts-cards';
import { HEARTS_SIDES, type Seat } from './hearts-position';

export type Shuffler = readonly [number, number, number, number];
export type HeartsHidden = {
  readonly shuffler: Shuffler;
  readonly hands: readonly (readonly Card[])[];
};

const WORD = /^(0|[1-9][0-9]{0,9})$/;

export function writeHidden(hidden: HeartsHidden): string {
  return [hidden.shuffler.join('.'), ...hidden.hands.map(writeCards)].join('|');
}

function readShuffler(text: string): Shuffler | null {
  const words = text.split('.');
  if (words.length !== 4 || !words.every((word) => WORD.test(word)))
    return null;
  const state = words.map(Number);
  if (state.some((word) => word > 0xffffffff) || state.every((w) => w === 0))
    return null;
  return state as unknown as Shuffler;
}

export function readHidden(text: string): HeartsHidden | null {
  const parts = text.split('|');
  if (parts.length !== 5) return null;
  const shuffler = readShuffler(parts[0]!);
  if (shuffler === null) return null;
  const hands = parts.slice(1).map(parseCards);
  if (hands.some((hand) => hand === null)) return null;
  const all = hands.flat();
  if (new Set(all).size !== all.length) return null;
  return { shuffler, hands: hands as Card[][] };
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
  const state = [0, 1, 2, 3].map((i) => (words[i] ?? 0) >>> 0);
  return (state.every((word) => word === 0)
    ? [1, 0, 0, 0]
    : state) as unknown as Shuffler;
}

export function shuffleDeck(random: () => number): Card[] {
  const deck = [...DECK];
  for (let at = deck.length - 1; at > 0; at -= 1) {
    const pick = Math.min(at, Math.floor(random() * (at + 1)));
    [deck[at], deck[pick]] = [deck[pick]!, deck[at]!];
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
  const seat = hidden.hands.findIndex((hand) => hand.includes('2C'));
  if (seat < 0) throw new Error('every deal holds the two of clubs');
  return seat as Seat;
}
