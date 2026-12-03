import { defineGame } from '@libs/game-session-shared-ts/game-definition';
import type { GameNoticeText } from '@pkgs/turn-game-shared-ts/game-rules';
import { wordTilesAutomation } from './word-tiles-automation';
import { wordTilesPuzzleContent } from './word-tiles-puzzle';
import {
  WORD_TILES_REASONS,
  WORD_TILES_RULES,
  wordTilesBots,
  wordTilesRecord,
  wordTilesSideLabel,
} from './word-tiles-rules';
import { WORD_TILES_STARTER } from './word-tiles-starter';

function definition(rules: (typeof WORD_TILES_RULES)[2]) {
  return defineGame({
    rules,
    capabilities: {
      'vs-human': {},
      'vs-bot': { bots: wordTilesBots },
      history: { record: wordTilesRecord },
    },
    turnAutomation: wordTilesAutomation,
  });
}

const NOTICE = {
  side: wordTilesSideLabel,
  timeoutDraw: (side) =>
    `${wordTilesSideLabel(side)} ran out of time. The game is a draw.`,
  ending: (reason) =>
    reason === WORD_TILES_REASONS.out
      ? 'A player used their last tile with the bag empty.'
      : reason === WORD_TILES_REASONS.scoreless
        ? 'Six turns in a row scored nothing.'
        : undefined,
} satisfies GameNoticeText & {
  readonly timeoutDraw: NonNullable<GameNoticeText['timeoutDraw']>;
};

export const wordTilesGameShared = defineGame({
  rules: WORD_TILES_RULES[2],
  puzzleContent: { ...wordTilesPuzzleContent, starter: WORD_TILES_STARTER },
  capabilities: {
    'vs-human': {},
    'vs-bot': { bots: wordTilesBots },
    matchmaking: {
      namespace: 'word-tiles/',
      clockChoices: true as const,
      notice: NOTICE,
    },
    history: { record: wordTilesRecord },
  },
  turnAutomation: wordTilesAutomation,
});
export const wordTiles3GameShared = definition(WORD_TILES_RULES[3]);
export const wordTiles4GameShared = definition(WORD_TILES_RULES[4]);
