import { expect, test } from 'bun:test';
import { localLink } from '../src/mobile-links';

const origin = 'https://www.example.com';
test('verified product links keep callback parameters and puzzle routes', () => {
  for (const path of ['/sso-callback?code=123', '/chess/puzzle/abc#board']) {
    expect(localLink(origin + path, origin)).toBe(path);
  }
});
test('foreign origins, credentials and unsupported paths cannot navigate the bridge', () => {
  for (const url of [
    'javascript:void(0)',
    'invalid',
    'https://www.example.com.evil.test/sso-callback',
    'https://other@www.example.com/sso-callback',
    origin + '//evil.test',
    origin + '/assets/app.js',
  ]) {
    expect(localLink(url, origin)).toBeNull();
  }
});
