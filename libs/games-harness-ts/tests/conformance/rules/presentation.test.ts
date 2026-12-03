import { test } from 'bun:test';
import {
  gameFrameLaws,
  gamePresentationLaws,
} from '@libs/game-session-harness-ts/game-capability-laws';
import { forEveryGame } from '../game-suite';

forEveryGame(import.meta.path, (game) => {
  // regression: game-session-ending-descriptions-lost
  for (const law of gamePresentationLaws(game))
    test(law.name, law.check, 60_000);
  for (const law of gameFrameLaws(game)) test(law.name, law.check, 60_000);
});
