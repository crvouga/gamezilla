import { expect, test } from 'bun:test';
import { GameScreenHistory } from '@libs/spaces-client-ts/game-screen-history';

test('a rematch or reopening a minimized board keeps its last visited space screen', () => {
  const history = new GameScreenHistory();
  const visit = (screen: string) =>
    history.visit('friday', 'first-game', screen);
  visit('choices');
  visit('game-session');
  visit('history');
  visit('game-session');
  visit('game-session');
  history.visit('saturday', 'first-game', 'settings');
  expect(history.back('friday', 'first-game', 'game-session')).toBe('history');
  expect(history.back('friday', 'first-game', 'history')).toBe('choices');
});

test('direct entry and a newly selected game fall back to their own choices', () => {
  const history = new GameScreenHistory();
  history.visit('friday', 'first-game', 'settings');
  history.visit('friday', 'second-game', 'multiplayer');
  expect(history.back('friday', 'second-game', 'multiplayer')).toBe('choices');
  history.visit('friday', 'second-game', 'settings');
  history.forget('friday');
  expect(history.back('friday', 'second-game', 'multiplayer')).toBe('choices');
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

test('a remembered result can be restored after restart but leaving it still advances the feed', () => {
  const history = new GameScreenHistory();
  history.visit('home', 'game', 'puzzles');
  expect(history.shows('home', 'solved', true, true)).toBe(true);
  history.visit('home', 'game', 'choices');
  history.visit('home', 'game', 'puzzles');
  expect(history.shows('home', 'solved', true, true)).toBe(false);
  expect(history.shows('home', 'another', true, false)).toBe(false);
});
