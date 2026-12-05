import { expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { visibilityScript } from '@pkgs/ui-testing-bun-webview-shared-ts/visibility-script';
import { Window } from 'happy-dom';

// regression: browser-hidden-library-tab-visible
test('a draft in an inactive library panel is not visible', () => {
  const window = new Window();
  window.document.body.innerHTML = `
    <button id="mine">My creations</button>
    <section hidden><button id="draft">River</button></section>`;
  const visible = () => window.eval(visibilityScript(['#draft']));
  expect(visible()).toBe(false);
  expect(window.eval(visibilityScript(['#draft', '#mine']))).toBe(true);
  const panel = present(
    window.document.querySelector('section'),
    "window.document.querySelector('section')"
  );
  panel.hidden = false;
  expect(visible()).toBe(true);
  panel.style.display = 'none';
  expect(visible()).toBe(false);
  panel.style.display = 'block';
  panel.style.opacity = '0';
  expect(visible()).toBe(false);
});

test('transparent choice inputs require a visible label and ancestors', () => {
  const window = new Window();
  window.document.body.innerHTML = `
    <section><label for="choice">Choose</label>
      <input id="choice" type="radio" style="opacity:0">
    </section>`;
  const visible = () => window.eval(visibilityScript(['#choice']));
  expect(visible()).toBe(true);
  present(
    window.document.querySelector('section'),
    "window.document.querySelector('section')"
  ).hidden = true;
  expect(visible()).toBe(false);
});

test('a browser journey sees an element with no drawn box as not visible', () => {
  const window = new Window();
  window.document.body.innerHTML = `<div id="board"></div><p id="boxless" style="display:contents">River</p>`;
  const board = present(
    window.document.querySelector('#board'),
    "window.document.querySelector('#board')"
  );
  const size = (width: number, height: number) => {
    board.getBoundingClientRect = () => new window.DOMRect(0, 0, width, height);
  };
  const seen = (selector: string, requireBox: boolean) =>
    window.eval(visibilityScript([selector], 'visible', requireBox));
  size(0, 0);
  expect(seen('#board', false)).toBe(true);
  expect(seen('#board', true)).toBe(false);
  size(300, 0);
  expect(seen('#board', true)).toBe(false);
  size(300, 200);
  expect(seen('#board', true)).toBe(true);
  expect(seen('#boxless', true)).toBe(true);
});

test('a hidden retained menu does not mask the active account menu', () => {
  const window = new Window();
  window.document.body.innerHTML = `
    <section hidden><button data-testid="account">Previous menu</button></section>
    <button data-testid="account">Current menu</button>`;
  const selector = '[data-testid="account"]';
  expect(window.eval(visibilityScript([selector]))).toBe(true);
  expect(window.eval(visibilityScript([selector], 'hidden'))).toBe(false);
});
