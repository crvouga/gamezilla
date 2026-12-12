import { expect } from 'bun:test';
import { screen, within } from '@solidjs/testing-library';
import { FINISHED, GAME, mountPlaces } from './multiplayer-places-fixture';

export const ids = (...names: readonly string[]) =>
  names.filter((name) => screen.queryByTestId(name) !== null);

export function mark(): { stage: string | null; place: string | null } {
  const root = screen.getByTestId('multiplayer-screen');
  return {
    stage: root.getAttribute('data-stage'),
    place: root.getAttribute('data-place'),
  };
}

export const GAME_COMMANDS = [
  'multiplayer-offer-draw',
  'multiplayer-flip-board',
  'multiplayer-open-moves',
  'multiplayer-browse-games',
  'multiplayer-resign',
  'multiplayer-abort',
] as const;

export const PLAY_FROM_STAGES = [
  'searching',
  'setup',
  'loading',
  'unavailable',
  'finished',
] as const;

export const FILLED_COMMAND =
  'button[data-variant="solid"]:not([data-testid^="multiplayer-move-"])';

export function sceneEveryPlaceNamesItsStageAnd() {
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

export function sceneAWatcherWithNoGameIs() {
  const view = mountPlaces({ stage: 'unavailable' });
  const state = screen.getByTestId('multiplayer-unavailable');
  expect(state.textContent).toContain(
    'No multiplayer game is available to you.'
  );
  screen.getByTestId('multiplayer-unavailable-action').click();
  expect(view.props().onLeave).toHaveBeenCalledTimes(1);
}

export function sceneTheConnectionNoticeAndARefusal() {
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

export function sceneAPlaceOpenedInAStage() {
  const view = mountPlaces({ stage: 'playing', open: 'commands' });
  expect(view.place()).toBe('commands');
  view.setStage('finished');
  expect(view.place()).toBe('result');
  view.setStage('playing');
  expect(view.place()).toBe('stage');
}

export function sceneAPersonSteppingThroughTheMoves() {
  const view = mountPlaces({ stage: 'playing', open: 'moves' });
  view.set({ game: FINISHED });
  view.setStage('finished');
  expect(view.place()).toBe('moves');
  expect(view.props().commands.returnToCurrent).not.toHaveBeenCalled();
  expect(mark()).toEqual({ stage: 'finished', place: 'moves' });
}

export function sceneLeavingTheMovesReturnsTheBoard() {
  const view = mountPlaces({ stage: 'playing' });
  screen.getByTestId('multiplayer-move-1').click();
  expect(view.place()).toBe('moves');
  expect(view.props().commands.returnToCurrent).not.toHaveBeenCalled();
  view.setStage('searching');
  expect(view.props().commands.returnToCurrent).toHaveBeenCalledTimes(1);
}

export function scenePlayHoldsTheBoardTheTwo() {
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

export function sceneOfferingADrawIsOnePress() {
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

export function sceneAWatcherIsShownNeitherAnd() {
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

export function sceneADrawOfferedToThePerson() {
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

export function sceneGameChoicesOpensBrowsingAndResign() {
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
    name: /^Resign multiplayer game/,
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

export function sceneBeforeBothHaveMovedLeavingIs() {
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
