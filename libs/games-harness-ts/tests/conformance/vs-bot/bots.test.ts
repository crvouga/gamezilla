import { test } from 'bun:test';
import { gameBotLaws } from '@libs/game-session-harness-ts/game-rules-laws';
import { forEveryTurnGame } from '../game-suite';

forEveryTurnGame(import.meta.path, (game) => {
  for (const law of gameBotLaws(game)) test(law.name, law.check, 60_000);
});
