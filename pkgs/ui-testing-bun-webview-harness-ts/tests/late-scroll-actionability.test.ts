// @io-wall-ok clock timers
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { runInThisContext } from 'node:vm';
import { GlobalRegistrator } from '@happy-dom/global-registrator';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import { BunWebviewDriver } from '@pkgs/ui-testing-bun-webview-shared-ts/bun-webview-driver';
import fc from 'fast-check';
import { microtaskFrames, trustedClick, webViewStub } from './web-view-support';

beforeAll(() => GlobalRegistrator.register());
afterAll(() => GlobalRegistrator.unregister());

type ShiftArgs = {
  height: number;
  top: number;
  reject: boolean;
  bar: number;
  cover?: boolean;
};

type ShiftState = {
  top: number;
  scrolls: number;
  clicks: number;
  actionable: boolean;
  covered: boolean;
};

type Globals = {
  frame: typeof globalThis.requestAnimationFrame;
  cancel: typeof globalThis.cancelAnimationFrame;
  hit: typeof document.elementFromPoint;
  height: number;
  width: number;
};

function snapshotGlobals(): Globals {
  return {
    frame: globalThis.requestAnimationFrame,
    cancel: globalThis.cancelAnimationFrame,
    hit: document.elementFromPoint,
    height: globalThis.innerHeight,
    width: globalThis.innerWidth,
  };
}

function setViewport(height: number, width: number): void {
  Object.defineProperty(globalThis, 'innerHeight', {
    configurable: true,
    value: height,
  });
  Object.defineProperty(globalThis, 'innerWidth', {
    configurable: true,
    value: width,
  });
}

function restoreGlobals(originals: Globals): void {
  globalThis.requestAnimationFrame = originals.frame;
  globalThis.cancelAnimationFrame = originals.cancel;
  document.elementFromPoint = originals.hit;
  setViewport(originals.height, originals.width);
  Reflect.deleteProperty(window, '__uiTestingPointerCounts');
}

function stubFrames(pending: Set<number>): void {
  globalThis.requestAnimationFrame = microtaskFrames(pending);
  globalThis.cancelAnimationFrame = (id) => {
    pending.delete(id);
  };
}

function stubLayout(
  button: Element,
  overlay: Element,
  args: ShiftArgs,
  state: ShiftState
): void {
  button.scrollIntoView = () => {
    state.scrolls++;
    state.top = (args.height - 44) / 2;
  };
  button.getBoundingClientRect = () =>
    new DOMRect(16, state.top, 167.71875, 44);
  document.elementFromPoint = (_x, y) => {
    if (y < 0 || y >= args.height) return null;
    const hidden = state.covered || y < args.bar || y > args.height - args.bar;
    return hidden ? overlay : button;
  };
}

function hitsButton(button: Element, height: number, y: number): boolean {
  return y >= 0 && y < height && document.elementFromPoint(100, y) === button;
}

async function nativeTap(
  button: Element,
  args: ShiftArgs,
  state: ShiftState
): Promise<void> {
  state.clicks++;
  state.top = args.top;
  state.covered = args.cover === true;
  let previousTop: number | null = null;
  for (let frame = 0; frame < 8; frame++) {
    await new Promise(requestAnimationFrame);
    const y = state.top + 22;
    const stable = previousTop === state.top;
    previousTop = state.top;
    if (stable && hitsButton(button, args.height, y)) {
      state.actionable = true;
      if (args.reject) throw new Error('native dispatch rejected');
      trustedClick(button);
      return;
    }
  }
  throw new Error('native actionability deadline');
}

async function lateShift(args: ShiftArgs) {
  document.body.innerHTML =
    '<button data-testid="content-start-attempt">Start a new attempt</button><footer></footer>';
  const button = present(
    document.querySelector('button'),
    "document.querySelector('button')"
  );
  const overlay = present(
    document.querySelector('footer'),
    "document.querySelector('footer')"
  );
  const originals = snapshotGlobals();
  const pending = new Set<number>();
  const state: ShiftState = {
    top: 100,
    scrolls: 0,
    clicks: 0,
    actionable: false,
    covered: false,
  };
  Reflect.deleteProperty(window, '__uiTestingPointerCounts');
  setViewport(args.height, 500);
  stubFrames(pending);
  stubLayout(button, overlay, args, state);
  const view = webViewStub({
    evaluate: async (script: string) => runInThisContext(script),
    click: () => nativeTap(button, args, state),
  });
  try {
    const failure = await new BunWebviewDriver({
      view,
      timers: createHarnessClock().timers,
    })
      .get('content-start-attempt')
      .tap()
      .then(
        () => null,
        (error: unknown) => error
      );
    return {
      clicks: state.clicks,
      scrolls: state.scrolls,
      actionable: state.actionable,
      failure,
      pending: pending.size,
    };
  } finally {
    restoreGlobals(originals);
  }
}

test('the offline Numberlink start button remains reachable after a late layout shift', async () => {
  // regression: browser-tap-late-layout-shift-outside-viewport
  const result = await lateShift({
    height: 757,
    top: 753,
    reject: false,
    bar: 176,
  });
  expect(result).toEqual({
    clicks: 1,
    scrolls: 2,
    actionable: true,
    failure: null,
    pending: 0,
  });
});

test('late shifts preserve one native click and release tracking on success or rejection', async () => {
  await assertProperty(
    'late native selector scroll',
    fc.asyncProperty(
      fc.integer({ min: 480, max: 1000 }),
      fc.integer({ min: 1, max: 500 }),
      fc.boolean(),
      fc.boolean(),
      async (height, distance, above, reject) => {
        const result = await lateShift({
          height,
          top: above ? -44 - distance : height + distance,
          reject,
          bar: 80,
        });
        expect(result.clicks).toBe(1);
        expect(result.scrolls).toBe(2);
        expect(result.actionable).toBe(true);
        expect(result.pending).toBe(0);
        if (reject)
          expect(String(result.failure)).toContain('native dispatch rejected');
        else expect(result.failure).toBeNull();
      }
    )
  );
});

test('a target already visible after layout settles is not scrolled again', async () => {
  expect(
    await lateShift({ height: 757, top: 300, reject: false, bar: 80 })
  ).toEqual({
    clicks: 1,
    scrolls: 1,
    actionable: true,
    failure: null,
    pending: 0,
  });
});

test('a full-viewport overlay appearing after location remains a native hit-test rejection', async () => {
  const result = await lateShift({
    height: 757,
    top: 700,
    reject: false,
    bar: 80,
    cover: true,
  });
  expect(result.clicks).toBe(1);
  expect(result.actionable).toBe(false);
  expect(String(result.failure)).toContain('native actionability deadline');
  expect(result.pending).toBe(0);
});
