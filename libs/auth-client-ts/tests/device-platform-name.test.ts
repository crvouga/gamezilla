import { expect, test } from 'bun:test';
import { formatPlatform } from '@libs/auth-client-ts/device-parsers';

test('a device platform reads as its product name, not its stored code', () => {
  expect(formatPlatform('ios')).toBe('iOS');
  expect(formatPlatform('android')).toBe('Android');
  expect(formatPlatform('web')).toBe('Web');
  expect(formatPlatform('tvos')).toBe('tvos');
  expect(formatPlatform(null)).toBe('—');
});
