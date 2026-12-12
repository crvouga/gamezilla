import { parseCell } from '@libs/word-tiles-shared-ts/word-tiles-board';
import {
  DEFAULT_LEXICON_KEY,
  ENABLE_LEXICON,
  type Lexicon,
} from '@libs/word-tiles-shared-ts/word-tiles-lexicon';
import {
  EMPTY_BOARD,
  encodePosition,
  newPosition,
} from '@libs/word-tiles-shared-ts/word-tiles-position';
import { buildWordTrie } from '@libs/word-tiles-shared-ts/word-tiles-trie';
import type { LexiconState } from './use-word-tiles-lexicon';

const STORY_WORDS = new Set(['CAT', 'TOE', 'CATS', 'TEA', 'EAT']);

export const STORY_LEXICON: LexiconState = {
  status: 'ready',
  lexicon: {
    identity: ENABLE_LEXICON,
    trie: buildWordTrie(''),
    has: (word) => STORY_WORDS.has(word),
  } satisfies Lexicon,
};

export const STORY_LEXICON_KEY = DEFAULT_LEXICON_KEY;

export function boardWith(
  words: readonly {
    readonly from: string;
    readonly letters: string;
    readonly down?: boolean;
  }[]
): string {
  const cells = EMPTY_BOARD.split('');
  for (const word of words) {
    const start = parseCell(word.from);
    if (start === null) throw new Error(`No cell ${word.from}`);
    word.letters.split('').forEach((letter, at) => {
      cells[start + at * (word.down === true ? 15 : 1)] = letter;
    });
  }
  return cells.join('');
}

export const CAT_AND_TOE = boardWith([
  { from: 'g8', letters: 'CAT' },
  { from: 'i8', letters: 'TOE', down: true },
]);

export const CAT_AND_TOE_MOVES: readonly string[] = ['CAT g8 10', 'TOE i9 4'];

export const TWO_BINGOS = encodePosition({
  ...newPosition(3, STORY_LEXICON_KEY),
  board: boardWith([
    { from: 'e8', letters: 'JUKEBOX' },
    { from: 'i8', letters: 'BENZYLIC', down: true },
  ]),
  scores: [112, 120, 0],
  bag: 65,
  turn: 2,
});

export const TWO_BINGOS_MOVES: readonly string[] = [
  'JUKEBOX e8 112',
  'BENZYLIC i9 120',
];
