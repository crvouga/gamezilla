import { afterEach, describe, test } from 'bun:test';
import { cleanup } from '@solidjs/testing-library';
import {
  sceneAGameLostDrawnOrAborted,
  sceneAnAbortedGameAndAWatcher,
  sceneARematchOfferedToThePerson,
  sceneAWatcherOfAFinishedGame,
  sceneBackFromTheRatingsReturnsTo,
  sceneHoldsTheOutcomeARematchAnd,
  sceneTheMovesOfAFinishedGame,
  sceneTheResultIsToldBesideThe,
} from './multiplayer-places-commands';

afterEach(cleanup);

describe('the result', () => {
  test(
    'holds the outcome, a rematch and a new opponent, with the moves and ratings one row away',
    sceneHoldsTheOutcomeARematchAnd
  );

  test(
    'the result is told beside the final board, which stays whole, with nothing to close',
    sceneTheResultIsToldBesideThe
  );

  test(
    'a game lost, drawn or aborted is named as that on its card',
    sceneAGameLostDrawnOrAborted
  );

  test(
    'Back from the ratings returns to where they were opened from',
    sceneBackFromTheRatingsReturnsTo
  );

  test(
    'a watcher of a finished game is offered no search of their own',
    sceneAWatcherOfAFinishedGame
  );

  test(
    'a rematch offered to the person is the one filled command',
    sceneARematchOfferedToThePerson
  );

  test(
    'an aborted game and a watcher are offered no rematch',
    sceneAnAbortedGameAndAWatcher
  );

  test(
    'the moves of a finished game hold its record',
    sceneTheMovesOfAFinishedGame
  );
});
