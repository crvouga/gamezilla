import { expect, test } from 'bun:test';
import {
  DEFAULT_STYLE_KEY,
  loadAllAvatarStyles,
  loadAvatarStyle,
  loadedAvatarStyle,
  STYLE_KEYS,
} from '@libs/profile-shared-ts/dicebear-styles';

test('a style has no art until it is loaded, then the same art every time', async () => {
  expect(loadedAvatarStyle('pixelArt')).toBeUndefined();
  const [first, second] = await Promise.all([
    loadAvatarStyle('pixelArt'),
    loadAvatarStyle('pixelArt'),
  ]);
  expect(first).toBe(second);
  expect(loadedAvatarStyle('pixelArt')).toBe(first);
  expect(typeof first.create).toBe('function');
});

test('an unknown style draws with the default style', async () => {
  const fallback = await loadAvatarStyle('no-such-style');
  expect(fallback).toBe(await loadAvatarStyle(DEFAULT_STYLE_KEY));
  expect(loadedAvatarStyle('no-such-style')).toBe(fallback);
});

test('loading every style leaves each one ready', async () => {
  await loadAllAvatarStyles();
  for (const key of STYLE_KEYS) {
    expect(loadedAvatarStyle(key)).toBeDefined();
  }
});
