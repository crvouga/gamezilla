import { expect, test } from 'bun:test';
import { isPlayInput, playKeys } from '../storybook/play-input-protocol';

const spelled = (text: string): string =>
  playKeys(text)
    .map(({ press, key }) => `${press} ${key}`)
    .join(', ');

test('characters and named keys are pressed', () => {
  expect(spelled('a{Enter}')).toBe('press a, press Enter');
});

test('a held key stays down until it is released', () => {
  expect(spelled('{Control>}{Home}{/Control}')).toBe(
    'down Control, press Home, up Control'
  );
});

test('a repeated key goes down as often as asked, and up once', () => {
  expect(spelled('{ArrowUp>3/}')).toBe(
    'down ArrowUp, down ArrowUp, down ArrowUp, up ArrowUp'
  );
});

test('only input a browser can give is accepted', () => {
  expect(isPlayInput({ kind: 'click', x: 1, y: 2, times: 1 })).toBe(true);
  expect(isPlayInput({ kind: 'keys', keys: playKeys('a') })).toBe(true);
  expect(isPlayInput({ kind: 'click', x: 1, y: 2, times: 3 })).toBe(false);
  expect(isPlayInput({ kind: 'drag' })).toBe(false);
});
