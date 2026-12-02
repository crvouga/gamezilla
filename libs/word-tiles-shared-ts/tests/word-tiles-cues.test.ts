import { beforeAll, describe, expect, test } from 'bun:test';
import {
  wordTilesCues,
  wordTilesPuzzleCues,
} from '@libs/word-tiles-shared-ts/word-tiles-cues';
import { DEFAULT_LEXICON_KEY } from '@libs/word-tiles-shared-ts/word-tiles-lexicon';
import {
  encodePosition,
  newPosition,
} from '@libs/word-tiles-shared-ts/word-tiles-position';
import {
  encodePuzzle,
  INITIAL_WORD_TILES_PUZZLE_STATE,
  wordTilesPuzzleContent,
} from '@libs/word-tiles-shared-ts/word-tiles-puzzle';
import type {
  GameCueMover,
  TableCue,
} from '@pkgs/turn-game-shared-ts/game-cue';
import { boardWith, lexicon } from './word-tiles-fixtures';

beforeAll(async () => {
  await lexicon();
});

const MOVERS: readonly GameCueMover[] = ['viewer', 'opponent', 'watcher'];

const OPENING = newPosition(2, DEFAULT_LEXICON_KEY);
const CAT = boardWith([['g8', 'across', 'CAT']]);

function positionWith(board: string, turn: number, scoreless = 0): string {
  return encodePosition({ ...OPENING, board, turn, scoreless });
}

function between(
  before: string | null,
  after: string,
  mover: GameCueMover = 'viewer'
): readonly TableCue[] {
  return wordTilesCues({ before, after, action: null, mover });
}

describe('word tiles cues', () => {
  for (const mover of MOVERS) {
    test(`a word played on an empty board lands and is accepted for the ${mover}`, () => {
      expect(
        between(positionWith(OPENING.board, 0), positionWith(CAT, 1), mover)
      ).toEqual(['place', 'word-accepted']);
    });
  }

  test('a word played across a word on the board is accepted', () => {
    const crossed = boardWith([
      ['g8', 'across', 'CAT'],
      ['h7', 'down', 'AX'],
    ]);
    expect(between(positionWith(CAT, 1), positionWith(crossed, 0))).toEqual([
      'place',
      'word-accepted',
    ]);
  });

  test('a pass makes no cue', () => {
    expect(between(positionWith(CAT, 1), positionWith(CAT, 0, 1))).toEqual([]);
  });

  test('a position that did not change makes no cue', () => {
    const same = positionWith(CAT, 1);
    expect(between(same, same)).toEqual([]);
  });

  test('a position with no position before it makes no cue', () => {
    expect(between(null, positionWith(CAT, 1))).toEqual([]);
  });

  test('a position the game cannot read makes no cue', () => {
    expect(between('not a position', positionWith(CAT, 1))).toEqual([]);
  });
});

const PUZZLE = encodePuzzle({
  ruleset: 'r1',
  lexicon: DEFAULT_LEXICON_KEY,
  board: CAT,
  rack: 'SHOEING',
  target: 20,
});

function puzzleStateAfter(action: string): string {
  const next = wordTilesPuzzleContent.rules.apply(
    PUZZLE,
    INITIAL_WORD_TILES_PUZZLE_STATE,
    action
  );
  if (!next.accepted) throw new Error(`the fixture play ${action} is refused`);
  return next.state;
}

describe('word tiles puzzle cues', () => {
  for (const mover of MOVERS) {
    test(`a word below the target is still an accepted word for the ${mover}`, () => {
      expect(
        wordTilesPuzzleCues({
          before: INITIAL_WORD_TILES_PUZZLE_STATE,
          after: puzzleStateAfter('play:j8=0'),
          action: 'play:j8=0',
          mover,
          definition: PUZZLE,
        })
      ).toEqual(['word-accepted']);
    });
  }

  test('a state that did not change makes no cue', () => {
    expect(
      wordTilesPuzzleCues({
        before: INITIAL_WORD_TILES_PUZZLE_STATE,
        after: INITIAL_WORD_TILES_PUZZLE_STATE,
        action: 'play:j8=0',
        mover: 'viewer',
        definition: PUZZLE,
      })
    ).toEqual([]);
  });

  test('a state with no state before it makes no cue', () => {
    expect(
      wordTilesPuzzleCues({
        before: null,
        after: puzzleStateAfter('play:j8=0'),
        action: null,
        mover: 'viewer',
      })
    ).toEqual([]);
  });
});
