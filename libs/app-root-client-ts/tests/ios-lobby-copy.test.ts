import { expect, test } from 'bun:test';
import {
  countValue,
  iosLobbyCachedCounts,
  iosLobbyCountsKey,
  iosLobbyFirstCounts,
  iosLobbyLabels,
  iosSnapshotStorageKey,
} from '../src/ios-lobby-copy';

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

test('a saved lobby count parses without treating a miss as empty', () => {
  expect(iosLobbyCachedCounts('{"hosted":1,"live":2}')).toEqual({
    hosted: 1,
    live: 2,
  });
  expect(iosLobbyCachedCounts(null)).toBeNull();
  expect(iosLobbyCachedCounts('not-json')).toBeNull();
});

test('a saved lobby count is painted before a snapshot lookup', () => {
  expect(
    iosLobbyFirstCounts(['sqlite-snapshot:main'], '{"hosted":1,"live":1}')
  ).toEqual({ hosted: 1, live: 1 });
});

test('snapshot bytes with no saved count stay unknown', () => {
  expect(iosLobbyFirstCounts(['sqlite-snapshot:main'], null)).toBeNull();
  expect(iosLobbyFirstCounts(['sqlite-snapshot:main'], 'not-json')).toBeNull();
});

test('an indexed fallback key is not a local snapshot', () => {
  expect(iosLobbyFirstCounts(['sqlite-snapshot-idb:main'], null)).toEqual({
    hosted: 0,
    live: 0,
  });
});

test('no local database is an empty lobby', () => {
  expect(iosLobbyFirstCounts([], null)).toEqual({ hosted: 0, live: 0 });
});

test('the lobby count key is not a snapshot key', () => {
  expect(iosSnapshotStorageKey(iosLobbyCountsKey())).toBe(false);
  expect(iosSnapshotStorageKey('sqlite-snapshot-idb:main')).toBe(false);
  expect(iosSnapshotStorageKey('sqlite-snapshot:main')).toBe(true);
});
