import { expect, test } from 'bun:test';
import { GameScreenHistory } from '@libs/spaces-client-ts/game-screen-history';

test('a finished game is cleared away once its mode is left', () => {
  const history = new GameScreenHistory();
  history.visit('friday', 'game', 'vs-bot');
  expect(history.shows('friday', 'game-1', false)).toBe(true);
  expect(history.shows('friday', 'game-1', true)).toBe(true);
  history.visit('friday', 'game', 'choices');
  history.visit('friday', 'game', 'vs-bot');
  expect(history.shows('friday', 'game-1', true)).toBe(false);
});

test('a game first seen finished opens its mode on setup', () => {
  const history = new GameScreenHistory();
  history.visit('friday', 'game', 'vs-human');
  expect(history.shows('friday', 'game-1', true)).toBe(false);
});

test('a game still going when its mode was left shows how it ended', () => {
  const history = new GameScreenHistory();
  history.visit('friday', 'game', 'matchmaking');
  history.shows('friday', 'game-1', false);
  history.visit('friday', 'game', 'choices');
  history.visit('friday', 'game', 'matchmaking');
  expect(history.shows('friday', 'game-1', true)).toBe(true);
  history.visit('friday', 'game', 'choices');
  history.visit('friday', 'game', 'matchmaking');
  expect(history.shows('friday', 'game-1', true)).toBe(false);
});

test('switching game or closing the space also leaves the mode', () => {
  const history = new GameScreenHistory();
  history.visit('friday', 'game', 'vs-bot');
  history.shows('friday', 'game-1', true);
  history.shows('friday', 'game-2', false);
  history.shows('friday', 'game-2', true);
  history.visit('friday', 'checkers', 'vs-bot');
  expect(history.shows('friday', 'game-2', true)).toBe(false);
  history.shows('friday', 'game-3', false);
  history.spent('friday').set('puzzle-1', 5000);
  history.forget('friday');
  expect(history.shows('friday', 'game-3', true)).toBe(false);
  expect(history.spent('friday').size).toBe(0);
});

test('a finished game put away is no longer shown', () => {
  const history = new GameScreenHistory();
  history.visit('friday', 'game', 'vs-bot');
  history.shows('friday', 'game-1', false);
  expect(history.shows('friday', 'game-1', true)).toBe(true);
  history.dismiss('friday', 'game-1');
  expect(history.shows('friday', 'game-1', true)).toBe(false);
});

test('a finished game is cleared away once its mode is left', () => {
  const history = new GameScreenHistory();
  history.visit('friday', 'game', 'vs-bot');
  expect(history.shows('friday', 'game-1', false)).toBe(true);
  expect(history.shows('friday', 'game-1', true)).toBe(true);
  history.visit('friday', 'game', 'choices');
  history.visit('friday', 'game', 'vs-bot');
  expect(history.shows('friday', 'game-1', true)).toBe(false);
});

test('a game first seen finished opens its mode on setup', () => {
  const history = new GameScreenHistory();
  history.visit('friday', 'game', 'vs-human');
  expect(history.shows('friday', 'game-1', true)).toBe(false);
});

test('a game still going when its mode was left shows how it ended', () => {
  const history = new GameScreenHistory();
  history.visit('friday', 'game', 'matchmaking');
  history.shows('friday', 'game-1', false);
  history.visit('friday', 'game', 'choices');
  history.visit('friday', 'game', 'matchmaking');
  expect(history.shows('friday', 'game-1', true)).toBe(true);
  history.visit('friday', 'game', 'choices');
  history.visit('friday', 'game', 'matchmaking');
  expect(history.shows('friday', 'game-1', true)).toBe(false);
});

test('switching game or closing the space also leaves the mode', () => {
  const history = new GameScreenHistory();
  history.visit('friday', 'game', 'vs-bot');
  history.shows('friday', 'game-1', true);
  history.shows('friday', 'game-2', false);
  history.shows('friday', 'game-2', true);
  history.visit('friday', 'checkers', 'vs-bot');
  expect(history.shows('friday', 'game-2', true)).toBe(false);
  history.shows('friday', 'game-3', false);
  history.spent('friday').set('puzzle-1', 5000);
  history.forget('friday');
  expect(history.shows('friday', 'game-3', true)).toBe(false);
  expect(history.spent('friday').size).toBe(0);
});

test('a restored puzzle result lasts until the solver leaves puzzles', () => {
  const history = new GameScreenHistory();
  expect(history.showsPuzzle('friday', 'attempt', true)).toBe(true);
  history.visit('friday', 'game', 'puzzles');
  expect(history.showsPuzzle('friday', 'attempt', true)).toBe(true);
  history.visit('friday', 'game', 'choices');
  history.visit('friday', 'game', 'puzzles');
  expect(history.showsPuzzle('friday', 'attempt', true)).toBe(false);
  expect(history.showsPuzzle('saturday', 'attempt', true)).toBe(true);
});
