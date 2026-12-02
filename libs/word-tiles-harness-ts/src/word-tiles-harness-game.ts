import {
  assertHarnessGame,
  type TurnHarnessGame,
} from '@libs/game-session-harness-ts/harness-game';
import {
  wordTiles3GameClient,
  wordTiles4GameClient,
  wordTilesGameClient,
} from '@libs/word-tiles-client-ts/word-tiles-game-client';
import type { TableCue } from '@pkgs/turn-game-shared-ts/game-cue';
import {
  WORD_TILES_3_PLAYABLE,
  WORD_TILES_4_PLAYABLE,
  WORD_TILES_PLAYABLE,
} from './word-tiles-playable';
import { readWordTilesRecord } from './word-tiles-record-reading';

const PLAYED_WORD: readonly TableCue[] = ['place', 'word-accepted'];

function wordsThenPasses(
  victory: readonly string[],
  words: number
): readonly (readonly TableCue[])[] {
  return victory.map((_, move) => (move < words ? PLAYED_WORD : []));
}

export const WORD_TILES_HARNESS_GAME: TurnHarnessGame = assertHarnessGame({
  ...WORD_TILES_PLAYABLE,
  client: wordTilesGameClient,
  readRecord: readWordTilesRecord,
  cueExamples: wordsThenPasses(
    WORD_TILES_PLAYABLE.fixtures.firstSideVictory,
    1
  ),
});

export const WORD_TILES_3_HARNESS_GAME: TurnHarnessGame = assertHarnessGame({
  ...WORD_TILES_3_PLAYABLE,
  client: wordTiles3GameClient,
  cueExamples: wordsThenPasses(
    WORD_TILES_3_PLAYABLE.fixtures.firstSideVictory,
    1
  ),
});

export const WORD_TILES_4_HARNESS_GAME: TurnHarnessGame = assertHarnessGame({
  ...WORD_TILES_4_PLAYABLE,
  client: wordTiles4GameClient,
  cueExamples: wordsThenPasses(
    WORD_TILES_4_PLAYABLE.fixtures.firstSideVictory,
    3
  ),
});
