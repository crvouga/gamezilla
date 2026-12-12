import { expect, test } from 'bun:test';
import { contentBelow } from '@pkgs/ui-root-client-ts/loading-state';

function belowWaitIn(html: string): string | null {
  const root = document.createElement('div');
  root.innerHTML = html;
  const wait = root.querySelector('#wait');
  if (wait === null) throw new Error('no wait');
  return contentBelow(wait)?.textContent ?? null;
}

test('content after a wait jumps when the wait settles', () => {
  expect(belowWaitIn('<p id="wait"></p><p>After</p>')).toBe('After');
});

test('content after an ancestor of the wait jumps too', () => {
  expect(belowWaitIn('<section><p id="wait"></p></section><p>After</p>')).toBe(
    'After'
  );
});

test('nothing jumps when the wait comes last', () => {
  expect(belowWaitIn('<p>Before</p><p id="wait"></p>')).toBeNull();
});

test.each([
  ['beside it', '<div class="flex-row"><p id="wait"></p><p>Beside</p></div>'],
  ['floating over it', '<p id="wait"></p><p class="absolute">Over</p>'],
  ['empty', '<p id="wait"></p><p></p>'],
  [
    'outside a box that holds its own size',
    '<div class="flex-1"><p id="wait"></p></div><p>After</p>',
  ],
  [
    'in a dialog replaced whole',
    '<div data-settles="together"><p id="wait"></p><p>After</p></div>',
  ],
])('content that is %s does not jump', (_name, html) => {
  expect(belowWaitIn(html)).toBeNull();
});
