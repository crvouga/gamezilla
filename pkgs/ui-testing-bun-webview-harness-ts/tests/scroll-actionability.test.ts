// @io-wall-ok clock timers
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { runInThisContext } from 'node:vm';
import { GlobalRegistrator } from '@happy-dom/global-registrator';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import { BunWebviewDriver } from '@pkgs/ui-testing-bun-webview-shared-ts/bun-webview-driver';
import fc from 'fast-check';
import { trustedClick, webViewStub } from './web-view-support';

beforeAll(() => GlobalRegistrator.register());
afterAll(() => GlobalRegistrator.unregister());

type FooterPress = { top: number; clicks: number };

function stubFooterGeometry(
  button: Element,
  height: number,
  state: FooterPress
): void {
  button.scrollIntoView = (options) => {
    state.top =
      typeof options === 'object' && options.block === 'center'
        ? (height - 48) / 2
        : height - 48;
  };
  button.getBoundingClientRect = () => new DOMRect(10, state.top, 100, 48);
}

function pointOf(x: string | number, y?: number): [number, number] | null {
  if (typeof x !== 'string') return y === undefined ? null : [x, y];
  const target = document.querySelector(x);
  if (target === null) throw new Error(`Click target is missing: ${x}`);
  const box = target.getBoundingClientRect();
  return [box.left + box.width / 2, box.top + box.height / 2];
}

async function pressGesture(
  button: Element,
  state: FooterPress,
  x: string | number,
  y?: number
): Promise<void> {
  const point = pointOf(x, y);
  if (
    point === null ||
    document.elementFromPoint(point[0], point[1]) !== button
  )
    throw new Error('Find an opponent is covered by the sticky footer');
  state.clicks++;
  const counts = Reflect.get(window, '__uiTestingPointerCounts');
  counts.down++;
  counts.up++;
  trustedClick(button);
}

async function pressBelowFooter(
  height: number,
  footer: number
): Promise<number> {
  document.body.innerHTML =
    '<button data-testid="find">Find an opponent</button><footer></footer>';
  const button = present(
    document.querySelector('button'),
    "document.querySelector('button')"
  );
  const overlay = present(
    document.querySelector('footer'),
    "document.querySelector('footer')"
  );
  const previousFrame = globalThis.requestAnimationFrame;
  const previousHit = document.elementFromPoint;
  const state: FooterPress = { top: height + 100, clicks: 0 };
  Reflect.deleteProperty(window, '__uiTestingPointerCounts');
  stubFooterGeometry(button, height, state);
  document.elementFromPoint = (_x, y) =>
    y < height - footer ? button : overlay;
  globalThis.requestAnimationFrame = (callback) => {
    queueMicrotask(() => callback(0));
    return 1;
  };
  const view = webViewStub({
    evaluate: async (script: string) => runInThisContext(script),
    click: (x, y) => pressGesture(button, state, x, y),
  });
  try {
    const ui = new BunWebviewDriver({
      view,
      timers: createHarnessClock().timers,
    });
    await ui.get('find').tap();
    return state.clicks;
  } finally {
    globalThis.requestAnimationFrame = previousFrame;
    document.elementFromPoint = previousHit;
    Reflect.deleteProperty(window, '__uiTestingPointerCounts');
  }
}

// regression: webview-nearest-scroll-hides-game-action
test('a 48px Find button is pressed above the 80px sticky footer of a 720px page', async () => {
  expect(await pressBelowFooter(720, 80)).toBe(1);
  expect(await pressBelowFooter(480, 32)).toBe(1);
});

test('native button gestures remain actionable across viewport and sticky-footer sizes', async () => {
  await assertProperty(
    'native button scroll actionability',
    fc.asyncProperty(
      fc.integer({ min: 480, max: 1000 }),
      fc.integer({ min: 32, max: 160 }),
      async (height, footer) => {
        expect(await pressBelowFooter(height, footer)).toBe(1);
      }
    )
  );
});
