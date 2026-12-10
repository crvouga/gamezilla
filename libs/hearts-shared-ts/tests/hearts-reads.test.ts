import { describe, expect, test } from 'bun:test';
import {
  DECK,
  isCard,
  parseCards,
  sortCards,
  writeCards,
} from '@libs/hearts-shared-ts/hearts-cards';
import {
  type HeartsHidden,
  readHidden,
  writeHidden,
} from '@libs/hearts-shared-ts/hearts-hidden';
import {
  decodeHearts,
  encodeHearts,
  type HeartsPosition,
  INITIAL_HEARTS,
  type Seat,
  seatAfter,
} from '@libs/hearts-shared-ts/hearts-position';
import {
  MAX_REMEMBERED_READS,
  RememberedReads,
} from '@libs/hearts-shared-ts/hearts-read-cache';
import {
  currentTrick,
  seatToPlay,
  type Trick,
  tricksOf,
  trickWinner,
} from '@libs/hearts-shared-ts/hearts-tricks';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { createSeededRng } from '@pkgs/uuid-shared-ts/seeded-rng';
import { dealtTable, finished, playBots } from './hearts-table';

describe('cards read and written by their place in the deck', () => {
  test('only a rank followed by a suit is a card', () => {
    expect(DECK.every(isCard)).toBe(true);
    for (const text of ['', '2', '2CX', '1C', '2X', 'c2', '2c', 'C2'])
      expect(isCard(text)).toBe(false);
  });

  test('a hand reads back card by card and refuses a repeated card', () => {
    expect(parseCards('QSAH2C')).toEqual(['QS', 'AH', '2C']);
    expect(parseCards('')).toEqual([]);
    expect(parseCards('2C3C2C')).toBeNull();
    expect(parseCards('2C3')).toBeNull();
    expect(parseCards('2C1C')).toBeNull();
  });

  test('a hand is written clubs, diamonds, spades, hearts, low to high', () => {
    expect(writeCards(['AH', '2C', 'QS', 'TD', '3C'])).toBe('2C3CTDQSAH');
    expect(sortCards([...DECK].reverse())).toEqual([...DECK]);
    expect(sortCards(['3C', '3C', '2C'])).toEqual(['2C', '3C', '3C']);
  });
});

// regression: hearts-nightly-property-timeouts
describe('repeated reads of the same text', () => {
  test('give the one remembered reading, and forget the oldest past the bound', () => {
    let reads = 0;
    const reading = new RememberedReads((text) => {
      reads += 1;
      return text === 'unreadable' ? null : { text };
    });
    const read = (text: string) => reading.read(text);
    const first = read('0');
    expect(read('0')).toBe(present(first, 'first'));
    expect(reads).toBe(1);
    expect(read('unreadable')).toBeNull();
    expect(read('unreadable')).toBeNull();
    expect(reads).toBe(3);
    for (let at = 1; at <= MAX_REMEMBERED_READS; at += 1) read(String(at));
    expect(read('0')).not.toBe(first);
    expect(read('0')).toEqual({ text: '0' });
  });

  test('a position and its hands read once are the same reading after', () => {
    const table = dealtTable(createSeededRng(7).random);
    expect(decodeHearts(table.position)).toBe(
      present(decodeHearts(table.position), 'the position')
    );
    expect(readHidden(table.hidden)).toBe(
      present(readHidden(table.hidden), 'the hands')
    );
  });
});

function forgetEveryRead(): void {
  for (let deal = 1; deal <= MAX_REMEMBERED_READS * 2; deal += 1)
    if ((deal - 1) % 4 !== 3) decodeHearts(`hearts:${deal}:pass:0,0,0,0:-::-`);
  for (let seed = 1; seed <= MAX_REMEMBERED_READS; seed += 1)
    readHidden(dealtTable(createSeededRng(seed).random).hidden);
}

describe('a position or hands just written', () => {
  test('read back exactly as reading the written text afresh', () => {
    const table = dealtTable(createSeededRng(5).random);
    playBots(table, createSeededRng(6).random, { limit: 60 });
    const position = present(decodeHearts(table.position), 'the position');
    const hidden = present(readHidden(table.hidden), 'the hands');
    const unsorted: HeartsHidden = {
      shuffler: hidden.shuffler,
      hands: hidden.hands.map((hand) => [...hand].reverse()),
    };
    const positionText = encodeHearts({ ...position, plays: position.plays });
    const hiddenText = writeHidden(unsorted);
    const written = [decodeHearts(positionText), readHidden(hiddenText)];
    forgetEveryRead();
    expect(written).toEqual([
      decodeHearts(positionText),
      readHidden(hiddenText),
    ]);
    expect(readHidden(hiddenText)?.hands).toEqual(hidden.hands);
  });

  test('that could never be read stay unreadable', () => {
    const hidden = present(
      readHidden(dealtTable(createSeededRng(9).random).hidden),
      'the hands'
    );
    const twice = present(hidden.hands[0], 'a hand');
    for (const unreadable of [
      { ...hidden, shuffler: [0, 0, 0, 0] as const },
      { ...hidden, shuffler: [1.5, 0, 0, 0] as const },
      { ...hidden, hands: [twice, twice, ...hidden.hands.slice(2)] },
      { ...hidden, hands: hidden.hands.slice(1) },
    ])
      expect(readHidden(writeHidden(unreadable))).toBeNull();
    for (const unreachable of [
      { ...INITIAL_HEARTS, scores: [100, 0, 0, 0] },
      { ...INITIAL_HEARTS, deal: 4 },
      { ...INITIAL_HEARTS, scores: [10_000, 0, 0, 0], phase: 'done' as const },
      {
        ...INITIAL_HEARTS,
        phase: 'play' as const,
        lead: 0 as const,
        plays: ['3C' as const],
      },
    ])
      expect(decodeHearts(encodeHearts(unreachable))).toBeNull();
  });
});

function seatFromTricks(position: HeartsPosition): Seat | null {
  if (position.phase !== 'play' || position.lead === null) return null;
  const last: Trick | undefined = tricksOf(position).at(-1);
  if (last === undefined) return position.lead;
  return last.cards.length === 4
    ? trickWinner(last)
    : seatAfter(last.leader, last.cards.length);
}

test('the seat to play and the trick on the table follow every trick taken', () => {
  for (const seed of [3, 11, 29]) {
    const table = dealtTable(createSeededRng(seed).random);
    playBots(table, createSeededRng(seed + 1).random);
    expect(finished(table)).toBe(true);
    for (const step of table.steps) {
      const position = present(decodeHearts(step.position), 'a position');
      expect(seatToPlay(position)).toBe(seatFromTricks(position));
      expect(currentTrick(position)).toEqual(tricksOf(position).at(-1));
    }
  }
});
