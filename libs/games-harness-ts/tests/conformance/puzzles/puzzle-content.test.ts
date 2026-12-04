import { test } from 'bun:test';
import { gamePuzzleContentLaws } from '@libs/game-session-harness-ts/game-puzzle-content-laws';
import { isTurnHarnessGame } from '@libs/game-session-harness-ts/harness-game';
import { CONFORMANCE_GAMES } from '../../conformance-world';
import { forEveryTurnGame } from '../game-suite';

forEveryTurnGame(import.meta.path, (game) => {
  for (const law of gamePuzzleContentLaws(
    game,
    CONFORMANCE_GAMES.filter(isTurnHarnessGame)
  ))
    test(law.name, law.check);
});
