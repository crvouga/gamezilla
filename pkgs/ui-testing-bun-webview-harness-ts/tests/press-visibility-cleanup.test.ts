// @io-wall-ok clock timers
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { runInThisContext } from 'node:vm';
import { GlobalRegistrator } from '@happy-dom/global-registrator';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import { BunWebviewDriver } from '@pkgs/ui-testing-bun-webview-shared-ts/bun-webview-driver';
import type { BunWebView } from '@pkgs/ui-testing-bun-webview-shared-ts/bun-webview-host';
import fc from 'fast-check';
import { microtaskFrames, trustedClick, webViewStub } from './web-view-support';

beforeAll(() => GlobalRegistrator.register());
afterAll(() => GlobalRegistrator.unregister());

type TapRun = {
  readonly reject: boolean;
  readonly navigate: boolean;
  readonly frames: Set<number>;
  readonly failure: Error;
  navigated: boolean;
};

function stubTapEnvironment(target: Element, frames: Set<number>): () => void {
  const request = globalThis.requestAnimationFrame;
  const cancel = globalThis.cancelAnimationFrame;
  const hit = document.elementFromPoint;
  target.scrollIntoView = () => {};
  target.getBoundingClientRect = () => new DOMRect(0, 100, 100, 40);
  document.elementFromPoint = () => target;
  globalThis.requestAnimationFrame = microtaskFrames(frames);
  globalThis.cancelAnimationFrame = (id) => {
    frames.delete(id);
  };
  return () => {
    globalThis.requestAnimationFrame = request;
    globalThis.cancelAnimationFrame = cancel;
    document.elementFromPoint = hit;
  };
}

function tapView(target: Element, run: TapRun): BunWebView {
  return webViewStub({
    evaluate: async (script: string) => {
      const value = await runInThisContext(script);
      if (run.navigated && Array.isArray(value)) value[3] = 1;
      return value;
    },
    click: async (selector) => {
      expect(run.frames.size).toBe(1);
      expect(document.querySelector(String(selector))).toBe(target);
      if (run.navigate) {
        window.dispatchEvent(new Event('pagehide'));
        run.navigated = true;
      }
      if (run.reject) throw run.failure;
      if (!run.navigate) trustedClick(target);
    },
  });
}

async function tap(reject: boolean, navigate: boolean) {
  document.body.innerHTML =
    '<button data-testid="attempt" hidden></button><button data-testid="attempt">Start</button>';
  const target = present(
    document.querySelectorAll('button')[1],
    "document.querySelectorAll('button')[1]"
  );
  const frames = new Set<number>();
  const restore = stubTapEnvironment(target, frames);
  const run: TapRun = {
    reject,
    navigate,
    frames,
    failure: new Error('native click failed'),
    navigated: false,
  };
  const view = tapView(target, run);
  try {
    const error = await new BunWebviewDriver({
      view,
      timers: createHarnessClock().timers,
    })
      .get('attempt')
      .tap()
      .then(
        () => null,
        (caught: Error) => caught
      );
    if (reject) expect(error?.cause).toBe(run.failure);
    else expect(error).toBeNull();
    expect(frames.size).toBe(0);
    expect(target.hasAttribute('data-ui-testing-press-target')).toBe(false);
    expect(Reflect.has(window, '__uiTestingPressVisibility')).toBe(false);
  } finally {
    window.dispatchEvent(new Event('pagehide'));
    restore();
  }
}

test('a native tap releases its frame and marker after success, rejection or navigation', async () => {
  await assertProperty(
    'press visibility cleanup',
    fc.asyncProperty(fc.boolean(), fc.boolean(), tap)
  );
});
