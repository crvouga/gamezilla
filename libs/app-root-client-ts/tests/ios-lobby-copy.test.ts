import { expect, test } from 'bun:test';
import { countValue, iosLobbyLabels } from '../src/ios-lobby-copy';

test('an empty local database is the empty lobby', () => {
  expect(iosLobbyLabels(0, 0)).toEqual({
    empty: 'No spaces yet',
    hosting: null,
  });
});

test('one hosted space uses the singular hosting line', () => {
  expect(iosLobbyLabels(1, 1)).toEqual({
    empty: null,
    hosting: 'Hosting 1 space',
  });
});

test('several hosted spaces use the plural hosting line', () => {
  expect(iosLobbyLabels(2, 2)).toEqual({
    empty: null,
    hosting: 'Hosting 2 spaces',
  });
});

test('a shared space is not described as an empty lobby', () => {
  expect(iosLobbyLabels(0, 3)).toEqual({ empty: null, hosting: null });
});

test('sqlite count cells become numbers', () => {
  expect(countValue(1)).toBe(1);
  expect(countValue('2')).toBe(2);
  expect(countValue(3n)).toBe(3);
  expect(countValue(null)).toBe(0);
});
