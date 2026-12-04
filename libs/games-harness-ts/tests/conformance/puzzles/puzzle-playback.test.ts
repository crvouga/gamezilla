import { test } from 'bun:test';
import { gamePuzzlePlaybackLaws } from '@libs/game-session-harness-ts/game-puzzle-playback-laws';
import { forEveryTurnGame } from '../game-suite';

forEveryTurnGame(import.meta.path, (game) => {
  for (const law of gamePuzzlePlaybackLaws(game)) test(law.name, law.check);
});
