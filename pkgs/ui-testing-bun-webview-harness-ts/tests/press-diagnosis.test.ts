// @io-wall-ok clock timers
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { runInThisContext } from 'node:vm';
import { GlobalRegistrator } from '@happy-dom/global-registrator';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { BunWebviewDriver } from '@pkgs/ui-testing-bun-webview-shared-ts/bun-webview-driver';
import { webViewStub } from './web-view-support';

beforeAll(() => GlobalRegistrator.register());
afterAll(() => GlobalRegistrator.unregister());

const TIMEOUT =
  'timeout waiting for \'[data-testid="space-stop"]\' to be actionable';

async function tapFailure(
  boxes: () => DOMRect,
  hit: (end: Element) => Element
): Promise<string> {
  document.body.innerHTML =
    '<button data-testid="space-stop" aria-label="Stop space">End</button>' +
    '<div data-testid="space-share-sheet"><span aria-label="Invite">Invite</span></div>';
  const end = present(
    document.querySelector('button'),
    "document.querySelector('button')"
  );
  const previousFrame = globalThis.requestAnimationFrame;
  const previousHit = document.elementFromPoint;
  end.scrollIntoView = () => {};
  end.getBoundingClientRect = boxes;
  document.elementFromPoint = () => hit(end);
  globalThis.requestAnimationFrame = (callback) => {
    queueMicrotask(() => callback(0));
    return 1;
  };
  const view = webViewStub({
    evaluate: async (script: string) => runInThisContext(script),
    click: async () => {
      throw new Error(TIMEOUT);
    },
  });
  try {
    const ui = new BunWebviewDriver({
      view,
      timers: createHarnessClock().timers,
    });
    return await ui
      .get('space-stop')
      .tap()
      .then(
        () => 'tapped',
        (error: unknown) => String(error)
      );
  } finally {
    globalThis.requestAnimationFrame = previousFrame;
    document.elementFromPoint = previousHit;
  }
}

// regression: release-journey-tap-blocker-unnamed
test('a tap that never becomes actionable names what covers the element', async () => {
  const message = await tapFailure(
    () => new DOMRect(300, 10, 40, 40),
    () =>
      present(document.querySelector('span'), "document.querySelector('span')")
  );
  expect(message).toContain(TIMEOUT);
  expect(message).toContain('still at 300,10,40,40');
  expect(message).toContain('hits <span position= z=> < <div position= z=>');
  expect(message).not.toContain('Invite');
  expect(message).not.toContain('space-share-sheet');
});

test('a tap that never becomes actionable says the element kept moving', async () => {
  let left = 300;
  const message = await tapFailure(
    () => new DOMRect((left += 3), 10, 40, 40),
    (end) => end
  );
  expect(message).toContain(TIMEOUT);
  expect(message).toContain('moving: ');
  expect(message).toContain('hits the element');
});

// regression: browser-buried-back-unnamed-screen
test('a control buried under a stacked screen names both screens', async () => {
  document.body.innerHTML =
    '<section data-screen="settings"><button data-testid="nav-back">Back</button></section>' +
    '<section data-screen="tabs-home"><div><div>Home</div></div></section>';
  const back = present(
    document.querySelector('button'),
    "document.querySelector('button')"
  );
  back.scrollIntoView = () => {};
  back.getBoundingClientRect = () => new DOMRect(8, 4, 44, 44);
  const previousFrame = globalThis.requestAnimationFrame;
  const previousHit = document.elementFromPoint;
  document.elementFromPoint = () =>
    present(
      document.querySelector('[data-screen="tabs-home"] div div'),
      'document.querySelector(\'[data-screen="tabs-home"] div div\')'
    );
  globalThis.requestAnimationFrame = (callback) => {
    queueMicrotask(() => callback(0));
    return 1;
  };
  const view = webViewStub({
    evaluate: async (script: string) => runInThisContext(script),
    click: async () => {
      throw new Error('timeout waiting for \'[data-testid="nav-back"]\'');
    },
  });
  try {
    const message = await new BunWebviewDriver({
      view,
      timers: createHarnessClock().timers,
    })
      .get('nav-back')
      .tap()
      .then(
        () => 'tapped',
        (error: unknown) => String(error)
      );
    expect(message).toContain('on screen tabs-home');
    expect(message).toContain('the element is on screen settings');
    expect(message).not.toContain('Home');
  } finally {
    globalThis.requestAnimationFrame = previousFrame;
    document.elementFromPoint = previousHit;
  }
});

test('a control under a modal names the modal by its components', async () => {
  document.body.innerHTML =
    '<section data-screen="account"><button data-testid="nav-back">Back</button></section>' +
    '<div data-component="SurfaceStackLayer"><div data-component="ModalRoot"><div>' +
    '<div data-component="FocusTrap"><div data-component="ResponsiveSurface">' +
    '<div data-component="ModalScrim"></div></div></div></div></div></div>';
  const back = present(
    document.querySelector('button'),
    "document.querySelector('button')"
  );
  back.scrollIntoView = () => {};
  back.getBoundingClientRect = () => new DOMRect(8, 4, 44, 44);
  const previousFrame = globalThis.requestAnimationFrame;
  const previousHit = document.elementFromPoint;
  document.elementFromPoint = () =>
    present(
      document.querySelector('[data-component="ModalScrim"]'),
      'document.querySelector(\'[data-component="ModalScrim"]\')'
    );
  globalThis.requestAnimationFrame = (callback) => {
    queueMicrotask(() => callback(0));
    return 1;
  };
  const view = webViewStub({
    evaluate: async (script: string) => runInThisContext(script),
    click: async () => {
      throw new Error('timeout waiting for \'[data-testid="nav-back"]\'');
    },
  });
  try {
    const message = await new BunWebviewDriver({
      view,
      timers: createHarnessClock().timers,
    })
      .get('nav-back')
      .tap()
      .then(
        () => 'tapped',
        (error: unknown) => String(error)
      );
    expect(message).toContain('hits <div ModalScrim position=');
    expect(message).toContain('< <div ModalRoot position=');
    expect(message).toContain('< <div SurfaceStackLayer position=');
  } finally {
    globalThis.requestAnimationFrame = previousFrame;
    document.elementFromPoint = previousHit;
  }
});
