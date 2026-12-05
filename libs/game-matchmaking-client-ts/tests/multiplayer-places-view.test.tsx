import { afterEach, describe, test } from 'bun:test';
import { cleanup } from '@solidjs/testing-library';
import {
  goesToPlayFrom,
  sceneAGameWithNothingToCommand,
  sceneAnEarlierPositionIsNamedWith,
  sceneAnUnfinishedGameOffersNoRecord,
  sceneARefusedDrawOfferStaysOn,
  sceneAWatcherIsOfferedOnlyTheir,
  sceneChoosingAMoveOnTheGame,
  sceneFlippingTheBoardReturnsToThe,
  sceneOfferingADrawReturnsToThe,
  sceneOnTheCurrentPositionThereIs,
  sceneResigningOnlyAsksAndTheConfirmation,
  sceneWhilePrivateSetupsAreChosenThe,
} from './multiplayer-places-commands';
import {
  PLAY_FROM_STAGES,
  sceneADrawOfferedToThePerson,
  sceneAPersonSteppingThroughTheMoves,
  sceneAPlaceOpenedInAStage,
  sceneAWatcherIsShownNeitherAnd,
  sceneAWatcherWithNoGameIs,
  sceneBeforeBothHaveMovedLeavingIs,
  sceneEveryPlaceNamesItsStageAnd,
  sceneGameChoicesOpensBrowsingAndResign,
  sceneLeavingTheMovesReturnsTheBoard,
  sceneOfferingADrawIsOnePress,
  scenePlayHoldsTheBoardTheTwo,
  sceneTheConnectionNoticeAndARefusal,
} from './multiplayer-places-scenes';

afterEach(cleanup);

describe('each stage opens on its own small screen', () => {
  test(
    'every place names its stage and itself on the one mark',
    sceneEveryPlaceNamesItsStageAnd
  );

  test(
    'a watcher with no game is told so and given the way back',
    sceneAWatcherWithNoGameIs
  );

  test(
    'the connection notice and a refusal show on every place',
    sceneTheConnectionNoticeAndARefusal
  );
});

describe('a place does not outlive its stage', () => {
  test(
    'a place opened in a stage is forgotten when the stage changes, even on return',
    sceneAPlaceOpenedInAStage
  );

  test(
    'a person stepping through the moves goes on when the game ends',
    sceneAPersonSteppingThroughTheMoves
  );

  test(
    'leaving the moves returns the board to the game as it stands',
    sceneLeavingTheMovesReturnsTheBoard
  );
});

describe('play holds the board and one way to the commands', () => {
  test(
    'play holds the board, the two commands a game is left by, and the menu for the rest',
    scenePlayHoldsTheBoardTheTwo
  );

  test(
    'offering a draw is one press from the board; resigning asks first',
    sceneOfferingADrawIsOnePress
  );

  test(
    'a watcher is shown neither, and a draw being answered is not offered again',
    sceneAWatcherIsShownNeitherAnd
  );

  test.each(PLAY_FROM_STAGES)(
    'going from %s to play immediately exposes the board and turn',
    goesToPlayFrom
  );

  test(
    'a draw offered to the person is answered under the board',
    sceneADrawOfferedToThePerson
  );

  // regression: matched-game-choices-menu-sections
  test(
    'Game choices opens browsing and Resign has its own section',
    sceneGameChoicesOpensBrowsingAndResign
  );

  test(
    'before both have moved, leaving is aborting',
    sceneBeforeBothHaveMovedLeavingIs
  );

  test(
    'offering a draw returns to the game once it is accepted',
    sceneOfferingADrawReturnsToThe
  );

  test(
    'a refused draw offer stays on the commands',
    sceneARefusedDrawOfferStaysOn
  );

  test(
    'flipping the board returns to the game',
    sceneFlippingTheBoardReturnsToThe
  );

  // regression: multiplayer-result-covers-confirmation
  test(
    'resigning only asks, and the confirmation outlives the game ending under it',
    sceneResigningOnlyAsksAndTheConfirmation
  );

  test(
    'a watcher is offered only their own board and the moves',
    sceneAWatcherIsOfferedOnlyTheir
  );

  test(
    'a game with nothing to command shows no way to the commands',
    sceneAGameWithNothingToCommand
  );

  test(
    'while private setups are chosen the commands offer no moves to step through',
    sceneWhilePrivateSetupsAreChosenThe
  );
});

describe('the moves are a place of their own', () => {
  test(
    'choosing a move on the game opens the moves on it',
    sceneChoosingAMoveOnTheGame
  );

  test(
    'an earlier position is named, with one step back to the game as it stands',
    sceneAnEarlierPositionIsNamedWith
  );

  test(
    'on the current position there is nothing to return to',
    sceneOnTheCurrentPositionThereIs
  );

  test(
    'an unfinished game offers no record; a finished one offers it with the moves',
    sceneAnUnfinishedGameOffersNoRecord
  );
});
