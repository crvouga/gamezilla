import { afterEach, describe, expect, test } from 'bun:test';
import { cleanup, screen, within } from '@solidjs/testing-library';
import { FINISHED, GAME, mountPlaces } from './multiplayer-places-fixture';

afterEach(cleanup);

const ids = (...names: readonly string[]) =>
  names.filter((name) => screen.queryByTestId(name) !== null);

function mark(): { stage: string | null; place: string | null } {
  const root = screen.getByTestId('multiplayer-screen');
  return {
    stage: root.getAttribute('data-stage'),
    place: root.getAttribute('data-place'),
  };
}

const GAME_COMMANDS = [
  'multiplayer-offer-draw',
  'multiplayer-flip-board',
  'multiplayer-open-moves',
  'multiplayer-browse-games',
  'multiplayer-resign',
  'multiplayer-abort',
] as const;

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

const PLAY_FROM_STAGES = [
  'searching',
  'setup',
  'loading',
  'unavailable',
  'finished',
] as const;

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

const FILLED_COMMAND =
  'button[data-variant="solid"]:not([data-testid^="multiplayer-move-"])';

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

function sceneEveryPlaceNamesItsStageAnd() {
  const view = mountPlaces({ stage: 'loading' });
  expect(mark()).toEqual({ stage: 'loading', place: 'status' });
  expect(ids('multiplayer-loading', 'multiplayer-unavailable')).toEqual([
    'multiplayer-loading',
  ]);
  view.setStage('unavailable');
  expect(mark()).toEqual({ stage: 'unavailable', place: 'status' });
  view.setStage('idle');
  expect(mark()).toEqual({ stage: 'idle', place: 'home' });
  view.setStage('searching');
  expect(mark()).toEqual({ stage: 'searching', place: 'searching' });
  expect(ids('multiplayer-waiting', 'multiplayer-stop')).toHaveLength(2);
  view.setStage('setup');
  expect(mark()).toEqual({ stage: 'setup', place: 'private-setup' });
  expect(ids('slot-setup', 'slot-board')).toHaveLength(2);
  view.setStage('playing');
  expect(mark()).toEqual({ stage: 'playing', place: 'stage' });
  view.set({ game: FINISHED });
  view.setStage('finished');
  expect(mark()).toEqual({ stage: 'finished', place: 'result' });
  expect(ids('multiplayer-announcement', 'slot-board')).toHaveLength(2);
}

function sceneAWatcherWithNoGameIs() {
  const view = mountPlaces({ stage: 'unavailable' });
  const state = screen.getByTestId('multiplayer-unavailable');
  expect(state.textContent).toContain(
    'No multiplayer game is available to you.'
  );
  screen.getByTestId('multiplayer-unavailable-action').click();
  expect(view.props().onLeave).toHaveBeenCalledTimes(1);
}

function sceneTheConnectionNoticeAndARefusal() {
  const view = mountPlaces({
    stage: 'idle',
    props: {
      online: false,
      error: 'Not now.',
      find: { players: 2, timed: true, timeControl: '5+0' },
    },
  });
  const noticed = () =>
    ids(
      'multiplayer-offline',
      'multiplayer-waiting-offline',
      'multiplayer-error'
    );
  for (const open of [
    'multiplayer-open-time-control',
    'multiplayer-open-ratings',
    'multiplayer-open-guide',
  ]) {
    expect(noticed()).toHaveLength(2);
    screen.getByTestId(open).click();
    expect(noticed()).toHaveLength(2);
    view.setStage('searching');
    view.setStage('idle');
  }
  expect(view.place()).toBe('home');
  for (const stage of ['searching', 'setup', 'playing'] as const) {
    view.setStage(stage);
    expect(noticed()).toHaveLength(2);
  }
  screen.getByTestId('multiplayer-open-commands').click();
  expect(noticed()).toHaveLength(2);
  screen.getByTestId('multiplayer-open-moves').click();
  expect(noticed()).toHaveLength(2);
  view.set({ game: FINISHED });
  view.setStage('finished');
  expect(noticed()).toHaveLength(2);
}

function sceneAPlaceOpenedInAStage() {
  const view = mountPlaces({ stage: 'playing', open: 'commands' });
  expect(view.place()).toBe('commands');
  view.setStage('finished');
  expect(view.place()).toBe('result');
  view.setStage('playing');
  expect(view.place()).toBe('stage');
}

function sceneAPersonSteppingThroughTheMoves() {
  const view = mountPlaces({ stage: 'playing', open: 'moves' });
  view.set({ game: FINISHED });
  view.setStage('finished');
  expect(view.place()).toBe('moves');
  expect(view.props().commands.returnToCurrent).not.toHaveBeenCalled();
  expect(mark()).toEqual({ stage: 'finished', place: 'moves' });
}

function sceneLeavingTheMovesReturnsTheBoard() {
  const view = mountPlaces({ stage: 'playing' });
  screen.getByTestId('multiplayer-move-1').click();
  expect(view.place()).toBe('moves');
  expect(view.props().commands.returnToCurrent).not.toHaveBeenCalled();
  view.setStage('searching');
  expect(view.props().commands.returnToCurrent).toHaveBeenCalledTimes(1);
}

function scenePlayHoldsTheBoardTheTwo() {
  mountPlaces({ stage: 'playing' });
  expect(ids(...GAME_COMMANDS)).toEqual([]);
  expect(
    ids(
      'slot-board',
      'slot-status',
      'multiplayer-offer-draw-now',
      'multiplayer-leave-now',
      'multiplayer-open-commands'
    )
  ).toHaveLength(5);
  expect(ids('multiplayer-move-1', 'multiplayer-move-2')).toHaveLength(2);
  expect(ids('multiplayer-review-back', 'multiplayer-moves')).toEqual([]);
}

function sceneOfferingADrawIsOnePress() {
  const view = mountPlaces({ stage: 'playing' });
  screen.getByTestId('multiplayer-offer-draw-now').click();
  expect(view.props().commands.offerDraw).toHaveBeenCalledTimes(1);
  const leave = screen.getByTestId('multiplayer-leave-now');
  expect(leave.textContent).toContain('Resign');
  leave.click();
  expect(view.props().commands.ask).toHaveBeenCalledWith('resign');
  expect(view.place()).toBe('stage');
  view.set({ game: { ...GAME, leave: 'abort' } });
  expect(screen.getByTestId('multiplayer-leave-now').textContent).toContain(
    'Abort'
  );
  screen.getByTestId('multiplayer-leave-now').click();
  expect(view.props().commands.ask).toHaveBeenLastCalledWith('abort');
}

function sceneAWatcherIsShownNeitherAnd() {
  const view = mountPlaces({
    stage: 'playing',
    props: { game: { ...GAME, leave: null, draw: 'none' } },
  });
  expect(ids('multiplayer-offer-draw-now', 'multiplayer-leave-now')).toEqual(
    []
  );
  view.set({ game: { ...GAME, draw: 'answer' } });
  expect(ids('multiplayer-offer-draw-now')).toEqual([]);
  expect(ids('multiplayer-accept-draw')).toHaveLength(1);
  expect(ids('multiplayer-leave-now')).toEqual([]);
  expect(ids('multiplayer-open-commands')).toHaveLength(1);
}

function sceneADrawOfferedToThePerson() {
  const view = mountPlaces({
    stage: 'playing',
    props: { game: { ...GAME, draw: 'answer' } },
  });
  screen.getByTestId('multiplayer-accept-draw').click();
  expect(view.props().commands.acceptDraw).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId('multiplayer-decline-draw')).toBeTruthy();
  screen.getByTestId('multiplayer-open-commands').click();
  expect(ids('multiplayer-offer-draw')).toEqual([]);
  const menu = screen.getByRole('dialog', { name: 'Game menu' });
  within(menu).getByTestId('multiplayer-commands-close').click();
  expect(view.place()).toBe('stage');
}

function sceneGameChoicesOpensBrowsingAndResign() {
  const view = mountPlaces({ stage: 'playing' });
  screen.getByTestId('multiplayer-open-commands').click();
  expect(view.place()).toBe('commands');
  const menu = screen.getByRole('dialog', { name: 'Game menu' });
  expect(
    GAME_COMMANDS.filter((name) => within(menu).queryByTestId(name) !== null)
  ).toEqual([
    'multiplayer-offer-draw',
    'multiplayer-flip-board',
    'multiplayer-open-moves',
    'multiplayer-browse-games',
    'multiplayer-resign',
  ]);
  expect(ids('slot-board')).toEqual(['slot-board']);
  const resign = within(menu).getByRole('button', {
    name: 'Resign multiplayer game',
  });
  expect(resign.closest('section')?.querySelectorAll('button')).toHaveLength(1);
  expect(within(menu).getByTestId('multiplayer-offer-draw').textContent).toBe(
    'Offer a multiplayer draw'
  );
  within(menu)
    .getByRole('button', { name: /Game choices/ })
    .click();
  expect(view.props().onLeave).toHaveBeenCalledTimes(1);
  expect(view.props().commands.ask).not.toHaveBeenCalled();
  expect(view.props().onConfirm).not.toHaveBeenCalled();
}

function sceneBeforeBothHaveMovedLeavingIs() {
  mountPlaces({
    stage: 'playing',
    open: 'commands',
    props: { game: { ...GAME, leave: 'abort' } },
  });
  expect(ids('multiplayer-abort', 'multiplayer-resign')).toEqual([
    'multiplayer-abort',
  ]);
  expect(screen.getByTestId('multiplayer-abort').textContent).toContain(
    'Abort the multiplayer game'
  );
}

async function sceneOfferingADrawReturnsToThe() {
  const view = mountPlaces({ stage: 'playing', open: 'commands' });
  screen.getByTestId('multiplayer-offer-draw').click();
  expect(view.props().commands.offerDraw).toHaveBeenCalledTimes(1);
  expect(
    screen.getByTestId('multiplayer-resign').hasAttribute('disabled')
  ).toBe(true);
  await Promise.resolve();
  await Promise.resolve();
  expect(view.place()).toBe('stage');
}

async function sceneARefusedDrawOfferStaysOn() {
  const view = mountPlaces({ stage: 'playing', open: 'commands' });
  view.set({
    commands: {
      ...view.props().commands,
      offerDraw: () => Promise.reject(new Error('refused')),
    },
  });
  screen.getByTestId('multiplayer-offer-draw').click();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  expect(view.place()).toBe('commands');
  expect(
    screen.getByTestId('multiplayer-resign').hasAttribute('disabled')
  ).toBe(false);
}

function sceneFlippingTheBoardReturnsToThe() {
  const view = mountPlaces({ stage: 'playing', open: 'commands' });
  screen.getByTestId('multiplayer-flip-board').click();
  expect(view.props().commands.flip).toHaveBeenCalledTimes(1);
  expect(view.place()).toBe('stage');
}

function sceneResigningOnlyAsksAndTheConfirmation() {
  const view = mountPlaces({ stage: 'playing', open: 'commands' });
  screen.getByTestId('multiplayer-resign').click();
  expect(view.props().commands.ask).toHaveBeenCalledWith('resign');
  expect(view.props().onConfirm).not.toHaveBeenCalled();
  expect(view.place()).toBe('commands');
  view.set({ confirming: 'resign' });
  const confirm = screen.getByTestId('multiplayer-confirm');
  view.set({ game: FINISHED });
  view.setStage('finished');
  expect(view.place()).toBe('result');
  expect(screen.getByTestId('multiplayer-confirm')).toBe(confirm);
  expect(screen.queryByTestId('game-result-close')).toBeNull();
  view.set({ confirming: null });
  expect(screen.getByTestId('game-result-close')).toBeTruthy();
}

function sceneAWatcherIsOfferedOnlyTheir() {
  mountPlaces({
    stage: 'playing',
    open: 'commands',
    props: { game: { ...GAME, leave: null, draw: 'none' } },
  });
  expect(ids(...GAME_COMMANDS)).toEqual([
    'multiplayer-flip-board',
    'multiplayer-open-moves',
  ]);
}

function sceneAGameWithNothingToCommand() {
  mountPlaces({
    stage: 'playing',
    props: {
      game: { ...GAME, leave: null, draw: 'none', flip: null, moves: null },
    },
  });
  expect(ids('multiplayer-open-commands')).toEqual([]);
}

function sceneWhilePrivateSetupsAreChosenThe() {
  const view = mountPlaces({
    stage: 'setup',
    props: { game: { ...GAME, leave: 'abort' } },
  });
  screen.getByTestId('multiplayer-open-commands').click();
  expect(view.place()).toBe('commands');
  expect(ids(...GAME_COMMANDS)).toEqual([
    'multiplayer-offer-draw',
    'multiplayer-flip-board',
    'multiplayer-browse-games',
    'multiplayer-abort',
  ]);
}

function sceneChoosingAMoveOnTheGame() {
  const view = mountPlaces({ stage: 'playing' });
  screen.getByTestId('multiplayer-move-1').click();
  expect(view.props().commands.chooseMove).toHaveBeenCalledWith(1);
  expect(view.place()).toBe('moves');
  expect(
    ids(
      'multiplayer-moves',
      'multiplayer-review-start',
      'multiplayer-review-back',
      'multiplayer-review-forward',
      'multiplayer-review-current',
      'multiplayer-flip-board'
    )
  ).toHaveLength(6);
}

function sceneAnEarlierPositionIsNamedWith() {
  const shownMoves = GAME.moves;
  if (shownMoves === null) throw new Error('the fixture game shows its moves');
  const view = mountPlaces({
    stage: 'playing',
    open: 'moves',
    props: {
      game: {
        ...GAME,
        moves: {
          ...shownMoves,
          shownPly: 1,
          reviewing: { after: '1. e4' },
        },
      },
    },
  });
  const stageStatus = within(
    screen.getByRole('region', { name: 'Game status' })
  );
  expect(
    stageStatus.getByTestId('multiplayer-reviewing').textContent
  ).toContain('You are reviewing an earlier position, after 1. e4.');
  expect(
    screen.getByTestId('multiplayer-move-1').getAttribute('aria-current')
  ).toBe('step');
  stageStatus.getByTestId('multiplayer-return-to-current').click();
  expect(view.props().commands.returnToCurrent).toHaveBeenCalledTimes(1);
  screen.getByTestId('multiplayer-review-back').click();
  expect(view.props().commands.stepBack).toHaveBeenCalledTimes(1);
}

function sceneOnTheCurrentPositionThereIs() {
  mountPlaces({ stage: 'playing', open: 'moves' });
  expect(ids('multiplayer-reviewing')).toEqual([]);
  expect(
    screen.getByTestId('multiplayer-review-forward').hasAttribute('disabled')
  ).toBe(true);
  expect(
    screen.getByTestId('multiplayer-review-current').hasAttribute('disabled')
  ).toBe(true);
  expect(
    screen.getByTestId('multiplayer-review-back').hasAttribute('disabled')
  ).toBe(false);
}

function sceneAnUnfinishedGameOffersNoRecord() {
  const view = mountPlaces({ stage: 'playing', open: 'moves' });
  const copies = [
    'multiplayer-copy-game-record',
    'multiplayer-copy-final-position',
  ];
  expect(ids(...copies)).toEqual([]);
  view.set({ game: FINISHED });
  screen.getByRole('button', { name: 'Game record' }).click();
  expect(ids(...copies)).toEqual(copies);
  screen.getByTestId('multiplayer-copy-final-position').click();
  expect(view.props().commands.copy).toHaveBeenCalledWith('final');
}

function sceneHoldsTheOutcomeARematchAnd() {
  const view = mountPlaces({
    stage: 'finished',
    width: 1440,
    props: { game: FINISHED },
  });
  expect(
    ids(
      'multiplayer-announcement',
      'slot-board',
      'multiplayer-offer-rematch',
      'multiplayer-new-opponent',
      'multiplayer-open-moves',
      'multiplayer-open-find',
      'multiplayer-open-ratings'
    )
  ).toHaveLength(7);
  expect(
    ids(
      ...GAME_COMMANDS.filter((id) => id !== 'multiplayer-open-moves'),
      'multiplayer-copy-game-record',
      'multiplayer-rating-game',
      'multiplayer-find'
    )
  ).toEqual([]);
  expect(ids('multiplayer-move-1', 'multiplayer-move-2')).toHaveLength(2);
  const filled = [...view.container.querySelectorAll(FILLED_COMMAND)].map(
    (button) => button.getAttribute('data-testid')
  );
  expect(filled).toEqual(['multiplayer-new-opponent']);
  screen.getByTestId('multiplayer-open-ratings').click();
  expect(view.place()).toBe('ratings');
  expect(screen.getByTestId('multiplayer-rating-game-value').textContent).toBe(
    '1512?'
  );
}

function sceneTheResultIsToldBesideThe() {
  const view = mountPlaces({ stage: 'playing' });
  view.set({ game: FINISHED });
  view.setStage('finished');
  const card = screen.getByTestId('multiplayer-announcement');
  expect(card.textContent).toContain('Victory');
  expect(card.textContent).toContain('You won the multiplayer game.');
  expect(card.textContent).toContain('By resignation.');
  expect(card.querySelector('[role="status"]')?.textContent).toBe(
    'VictoryYou won the multiplayer game.By resignation.'
  );
  expect(card.querySelector('h2')?.textContent).toBe(
    'You won the multiplayer game.'
  );
  expect(screen.getByTestId('slot-board').contains(card)).toBe(false);
  expect(screen.queryByRole('button', { name: 'Show the board' })).toBeNull();
  expect(
    ids('slot-board', 'multiplayer-new-opponent', 'multiplayer-offer-rematch')
  ).toHaveLength(3);
}

function sceneAGameLostDrawnOrAborted() {
  const view = mountPlaces({
    stage: 'finished',
    props: {
      game: FINISHED,
      result: { tone: 'lost', title: 'You lost' },
    },
  });
  const text = () => screen.getByTestId('multiplayer-announcement').textContent;
  expect(text()).toContain('Defeat');
  view.set({ result: { tone: 'drawn', title: 'The game was drawn' } });
  expect(text()).toContain('Draw');
  view.set({
    result: { tone: 'neutral', aborted: true, title: 'The game was aborted' },
  });
  expect(text()).toContain('Aborted');
  view.set({
    result: { tone: 'neutral', drawn: true, title: 'The game was drawn' },
  });
  expect(text()).toContain('Draw');
  view.set({ result: { tone: 'neutral', title: 'alice won' } });
  expect(text()).toContain('Final result');
}

function sceneBackFromTheRatingsReturnsTo() {
  const view = mountPlaces({ stage: 'finished', props: { game: FINISHED } });
  screen.getByTestId('multiplayer-open-ratings').click();
  expect(view.back()).toBe(true);
  expect(view.place()).toBe('result');
  screen.getByTestId('multiplayer-open-find').click();
  expect(view.place()).toBe('home');
  expect(mark()).toEqual({ stage: 'finished', place: 'home' });
  screen.getByTestId('multiplayer-open-ratings').click();
  expect(view.back()).toBe(true);
  expect(view.place()).toBe('home');
  expect(view.back()).toBe(true);
  expect(view.place()).toBe('result');
  expect(view.back()).toBe(false);
}

function sceneAWatcherOfAFinishedGame() {
  mountPlaces({
    stage: 'finished',
    props: { game: { ...FINISHED, rematch: 'none', newOpponent: false } },
  });
  expect(ids('multiplayer-open-find', 'multiplayer-new-opponent')).toEqual([]);
}

function sceneARematchOfferedToThePerson() {
  const view = mountPlaces({
    stage: 'finished',
    props: { game: { ...FINISHED, rematch: 'answer' } },
  });
  const filled = [...view.container.querySelectorAll(FILLED_COMMAND)].map(
    (button) => button.getAttribute('data-testid')
  );
  expect(filled).toEqual(['multiplayer-accept-rematch']);
}

function sceneAnAbortedGameAndAWatcher() {
  const view = mountPlaces({
    stage: 'finished',
    props: { game: { ...FINISHED, rematch: 'none', record: null } },
  });
  expect(
    ids('multiplayer-offer-rematch', 'multiplayer-accept-rematch')
  ).toEqual([]);
  expect(ids('multiplayer-new-opponent')).toHaveLength(1);
  view.set({ game: { ...FINISHED, rematch: 'none', newOpponent: false } });
  expect(ids('multiplayer-new-opponent')).toEqual([]);
  expect(ids('multiplayer-open-moves')).toHaveLength(1);
}

function sceneTheMovesOfAFinishedGame() {
  const view = mountPlaces({ stage: 'finished', props: { game: FINISHED } });
  screen.getByTestId('multiplayer-open-moves').click();
  screen.getByRole('button', { name: 'Game record' }).click();
  expect(view.place()).toBe('moves');
  expect(
    ids('multiplayer-copy-game-record', 'multiplayer-move-2')
  ).toHaveLength(2);
}

function goesToPlayFrom(from: (typeof PLAY_FROM_STAGES)[number]) {
  const view = mountPlaces({ stage: from });
  view.setStage('playing');
  expect(view.place()).toBe('stage');
  expect(ids('slot-board', 'slot-status')).toHaveLength(2);
  expect(ids('multiplayer-versus')).toEqual([]);
}
