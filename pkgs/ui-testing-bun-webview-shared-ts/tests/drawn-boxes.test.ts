// @io-wall-ok clock timers
import { expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { BunWebviewDriver } from '@pkgs/ui-testing-bun-webview-shared-ts/bun-webview-driver';
import type { BunWebView } from '@pkgs/ui-testing-bun-webview-shared-ts/bun-webview-host';
import { Window } from 'happy-dom';

async function seen(drawnBoxes: boolean, width: number, height: number) {
  const window = new Window({ settings: { enableJavaScriptEvaluation: true } });
  window.document.body.innerHTML = '<div data-testid="board"></div>';
  const board = present(
    window.document.querySelector('div'),
    "window.document.querySelector('div')"
  );
  board.getBoundingClientRect = () => new window.DOMRect(0, 0, width, height);
  const view: BunWebView = {
    navigate: async () => undefined,
    click: async () => undefined,
    press: async () => undefined,
    evaluate: async (script) => window.eval(script),
    screenshot: async () => new Uint8Array(),
    close: () => undefined,
  };
  const driver = new BunWebviewDriver({
    view,
    drawnBoxes,
    timers: createHarnessClock().timers,
  });
  try {
    return await driver.get('board').isVisible();
  } finally {
    await driver.close();
    await window.happyDOM.close();
  }
}

test('a real browser reports a zero-size board as not visible', async () => {
  expect(await seen(true, 0, 0)).toBe(false);
  expect(await seen(true, 320, 280)).toBe(true);
});

test('a document without layout keeps reporting an unsized board as visible', async () => {
  expect(await seen(false, 0, 0)).toBe(true);
});
