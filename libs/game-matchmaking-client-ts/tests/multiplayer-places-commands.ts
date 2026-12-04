import { expect } from 'bun:test';
import { screen, within } from '@solidjs/testing-library';
import { FINISHED, GAME, mountPlaces } from './multiplayer-places-fixture';
import {
  FILLED_COMMAND,
  GAME_COMMANDS,
  ids,
  mark,
  type PLAY_FROM_STAGES,
} from './multiplayer-places-scenes';

export async function sceneOfferingADrawReturnsToThe() {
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

export async function sceneARefusedDrawOfferStaysOn() {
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

export function sceneFlippingTheBoardReturnsToThe() {
  const view = mountPlaces({ stage: 'playing', open: 'commands' });
  screen.getByTestId('multiplayer-flip-board').click();
  expect(view.props().commands.flip).toHaveBeenCalledTimes(1);
  expect(view.place()).toBe('stage');
}

export function sceneResigningOnlyAsksAndTheConfirmation() {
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

export function sceneAWatcherIsOfferedOnlyTheir() {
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

export function sceneAGameWithNothingToCommand() {
  mountPlaces({
    stage: 'playing',
    props: {
      game: { ...GAME, leave: null, draw: 'none', flip: null, moves: null },
    },
  });
  expect(ids('multiplayer-open-commands')).toEqual([]);
}

export function sceneWhilePrivateSetupsAreChosenThe() {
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

export function sceneChoosingAMoveOnTheGame() {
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

export function sceneAnEarlierPositionIsNamedWith() {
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

export function sceneOnTheCurrentPositionThereIs() {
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

export function sceneAnUnfinishedGameOffersNoRecord() {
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

export function sceneHoldsTheOutcomeARematchAnd() {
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

export function sceneTheResultIsToldBesideThe() {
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

export function sceneAGameLostDrawnOrAborted() {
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

export function sceneBackFromTheRatingsReturnsTo() {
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

export function sceneAWatcherOfAFinishedGame() {
  mountPlaces({
    stage: 'finished',
    props: { game: { ...FINISHED, rematch: 'none', newOpponent: false } },
  });
  expect(ids('multiplayer-open-find', 'multiplayer-new-opponent')).toEqual([]);
}

export function sceneARematchOfferedToThePerson() {
  const view = mountPlaces({
    stage: 'finished',
    props: { game: { ...FINISHED, rematch: 'answer' } },
  });
  const filled = [...view.container.querySelectorAll(FILLED_COMMAND)].map(
    (button) => button.getAttribute('data-testid')
  );
  expect(filled).toEqual(['multiplayer-accept-rematch']);
}

export function sceneAnAbortedGameAndAWatcher() {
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

export function sceneTheMovesOfAFinishedGame() {
  const view = mountPlaces({ stage: 'finished', props: { game: FINISHED } });
  screen.getByTestId('multiplayer-open-moves').click();
  screen.getByRole('button', { name: 'Game record' }).click();
  expect(view.place()).toBe('moves');
  expect(
    ids('multiplayer-copy-game-record', 'multiplayer-move-2')
  ).toHaveLength(2);
}

export function goesToPlayFrom(from: (typeof PLAY_FROM_STAGES)[number]) {
  const view = mountPlaces({ stage: from });
  view.setStage('playing');
  expect(view.place()).toBe('stage');
  expect(ids('slot-board', 'slot-status')).toHaveLength(2);
  expect(ids('multiplayer-versus')).toEqual([]);
}
