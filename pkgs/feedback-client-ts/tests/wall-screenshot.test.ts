// @io-wall-ok network clock timers

import { afterEach, expect, spyOn, test } from 'bun:test';
import * as screenshotLibrary from 'modern-screenshot';
import { SCREENSHOT_DEADLINE_MS } from '../src/controller';
import { browserScreenshotPort } from '../src/wall-screenshot';

const CHESS_PIECE_SVG =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 48 48'%3E%3Cdefs%3E%3ClinearGradient id='body'%3E%3Cstop stop-color='%23fff9e9'/%3E%3C/linearGradient%3E%3C/defs%3E%3Cpath fill='url(%23body)' d='M0 0h48v48H0z'/%3E%3C/svg%3E\")";

afterEach(() => {
  document.body.innerHTML = '';
});

function createJpegCanvas() {
  const canvas = document.createElement('canvas');
  const encode = spyOn(canvas, 'toBlob').mockImplementation((callback) => {
    callback(new Blob(['capture'], { type: 'image/jpeg' }));
  });
  return { canvas, restore: () => encode.mockRestore() };
}

function mirrorBrowserSvgBackgroundCssom(target: Element, background: string) {
  const rawBackgrounds = new WeakMap<CSSStyleDeclaration, string>();
  const originalSetProperty = CSSStyleDeclaration.prototype.setProperty;
  const originalGetPropertyValue =
    CSSStyleDeclaration.prototype.getPropertyValue;
  const setPropSpy = spyOn(
    CSSStyleDeclaration.prototype,
    'setProperty'
  ).mockImplementation(function (
    this: CSSStyleDeclaration,
    property: string,
    value: string | null,
    priority?: string
  ) {
    if (
      property === 'background-image' &&
      typeof value === 'string' &&
      value.includes('data:image/svg+xml')
    ) {
      rawBackgrounds.set(this, value);
      return;
    }
    return originalSetProperty.call(this, property, value ?? '', priority);
  });
  const getPropSpy = spyOn(
    CSSStyleDeclaration.prototype,
    'getPropertyValue'
  ).mockImplementation(function (this: CSSStyleDeclaration, property: string) {
    if (property === 'background-image' && rawBackgrounds.has(this))
      return rawBackgrounds.get(this) ?? '';
    return originalGetPropertyValue.call(this, property);
  });
  const originalGetComputedStyle = window.getComputedStyle;
  const computedSpy = spyOn(window, 'getComputedStyle').mockImplementation(
    (element, pseudo) => {
      const style = originalGetComputedStyle.call(window, element, pseudo);
      if (element !== target || pseudo) return style;
      return new Proxy(style, {
        get(inner, prop, receiver) {
          if (prop === 'length') return inner.length + 1;
          if (prop === 'item')
            return (index: number) =>
              index === inner.length ? 'background-image' : inner.item(index);
          if (prop === 'getPropertyValue')
            return (name: string) =>
              name === 'background-image'
                ? background
                : inner.getPropertyValue(name);
          const value: unknown = Reflect.get(inner, prop, receiver);
          return typeof value === 'function' ? value.bind(inner) : value;
        },
      });
    }
  );
  return () => {
    computedSpy.mockRestore();
    setPropSpy.mockRestore();
    getPropSpy.mockRestore();
  };
}

function spyFetchUrls() {
  const urls: string[] = [];
  const fakeFetch: typeof fetch = Object.assign(
    (input: RequestInfo | URL) => {
      urls.push(
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : input.url
      );
      return Promise.resolve(new Response('not found', { status: 404 }));
    },
    { preconnect: globalThis.fetch.preconnect }
  );
  const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(fakeFetch);
  return { urls, restore: () => fetchSpy.mockRestore() };
}

test('asset waits and WebKit redraws leave time to attach the screenshot', async () => {
  const { canvas, restore: restoreCanvas } = createJpegCanvas();
  const received: { options?: screenshotLibrary.Options | undefined } = {};
  const render = spyOn(screenshotLibrary, 'domToCanvas').mockImplementation(
    async (nodeOrContext, options?: screenshotLibrary.Options) => {
      received.options =
        '__CONTEXT__' in nodeOrContext ? nodeOrContext : options;
      return canvas;
    }
  );

  try {
    const picture = await browserScreenshotPort(document).capture();
    const { options } = received;
    expect(picture?.contentType).toBe('image/jpeg');
    expect(options?.timeout ?? 0).toBeGreaterThan(0);
    expect(options?.timeout ?? 30_000).toBeLessThan(SCREENSHOT_DEADLINE_MS / 3);
    expect(options?.drawImageInterval ?? 100).toBeLessThan(20);
  } finally {
    render.mockRestore();
    restoreCanvas();
  }
});

test('inline SVG data URLs with internal url(#...) paints do not trigger network fetches', async () => {
  const piece = document.createElement('div');
  document.body.append(piece);
  const restoreCssom = mirrorBrowserSvgBackgroundCssom(piece, CHESS_PIECE_SVG);
  const { urls: fetched, restore: restoreFetch } = spyFetchUrls();
  const { canvas, restore: restoreCanvas } = createJpegCanvas();
  const render = spyOn(screenshotLibrary, 'domToCanvas').mockImplementation(
    async (nodeOrContext, options?: screenshotLibrary.Options) => {
      if ('__CONTEXT__' in nodeOrContext)
        await screenshotLibrary.domToForeignObjectSvg(nodeOrContext);
      else
        await screenshotLibrary.domToForeignObjectSvg(nodeOrContext, options);
      return canvas;
    }
  );

  try {
    const picture = await browserScreenshotPort(document).capture();
    expect(picture?.contentType).toBe('image/jpeg');
    expect(fetched).toEqual([]);
  } finally {
    restoreFetch();
    restoreCssom();
    render.mockRestore();
    restoreCanvas();
  }
});

test('caps Safari redraw count even on image-heavy screens and disables scrollbar cloning', async () => {
  for (let index = 0; index < 32; index += 1) {
    const tile = document.createElement('div');
    tile.style.backgroundImage = 'linear-gradient(#fff, #000)';
    document.body.append(tile);
  }

  let observedDrawImageCount: number | undefined;
  let observedCopyScrollbar: boolean | undefined;
  const { canvas, restore: restoreCanvas } = createJpegCanvas();
  const render = spyOn(screenshotLibrary, 'domToCanvas').mockImplementation(
    async (nodeOrContext, options?: screenshotLibrary.Options) => {
      const context =
        '__CONTEXT__' in nodeOrContext
          ? nodeOrContext
          : await screenshotLibrary.createContext(nodeOrContext, {
              ...options,
              autoDestruct: false,
            });
      try {
        context.drawImageCount = 32;
        await screenshotLibrary.domToForeignObjectSvg(context);
        observedDrawImageCount = context.drawImageCount;
        observedCopyScrollbar = context.isEnable('copyScrollbar');
      } finally {
        if (!('__CONTEXT__' in nodeOrContext))
          screenshotLibrary.destroyContext(context);
      }
      return canvas;
    }
  );

  try {
    await browserScreenshotPort(document).capture();
    expect(observedDrawImageCount).toBeLessThanOrEqual(2);
    expect(observedCopyScrollbar).toBe(false);
  } finally {
    render.mockRestore();
    restoreCanvas();
  }
});

test('aborts screenshot capture immediately when its signal aborts', async () => {
  const controller = new AbortController();
  controller.abort();
  const render = spyOn(screenshotLibrary, 'domToCanvas');
  try {
    const picture = await browserScreenshotPort(document).capture({
      signal: controller.signal,
    });
    expect(picture).toBeNull();
    expect(render).not.toHaveBeenCalled();
  } finally {
    render.mockRestore();
  }
});

test('yields to the main thread during slow DOM cloning so typing stays responsive', async () => {
  for (let index = 0; index < 12; index += 1) {
    document.body.append(document.createElement('div'));
  }

  let now = 0;
  const clock = spyOn(window.performance, 'now').mockImplementation(() => {
    now += 5;
    return now;
  });
  let macrotaskRanDuringClone = false;
  let cloneFinished = false;
  const { canvas, restore: restoreCanvas } = createJpegCanvas();
  const render = spyOn(screenshotLibrary, 'domToCanvas').mockImplementation(
    async (nodeOrContext, options?: screenshotLibrary.Options) => {
      window.setTimeout(() => {
        if (!cloneFinished) macrotaskRanDuringClone = true;
      }, 0);
      if ('__CONTEXT__' in nodeOrContext)
        await screenshotLibrary.domToForeignObjectSvg(nodeOrContext);
      else
        await screenshotLibrary.domToForeignObjectSvg(nodeOrContext, options);
      cloneFinished = true;
      return canvas;
    }
  );

  try {
    await browserScreenshotPort(document).capture();
    expect(macrotaskRanDuringClone).toBe(true);
  } finally {
    clock.mockRestore();
    render.mockRestore();
    restoreCanvas();
  }
});

test('stops cloning mid-capture and cleans up the sandbox iframe when aborted', async () => {
  for (let index = 0; index < 12; index += 1) {
    document.body.append(document.createElement('div'));
  }

  let now = 0;
  const clock = spyOn(window.performance, 'now').mockImplementation(() => {
    now += 5;
    return now;
  });
  const abort = new AbortController();
  let completedSvg = false;
  const canvas = document.createElement('canvas');
  const render = spyOn(screenshotLibrary, 'domToCanvas').mockImplementation(
    async (nodeOrContext, options?: screenshotLibrary.Options) => {
      window.setTimeout(() => abort.abort(), 0);
      if ('__CONTEXT__' in nodeOrContext)
        await screenshotLibrary.domToForeignObjectSvg(nodeOrContext);
      else
        await screenshotLibrary.domToForeignObjectSvg(nodeOrContext, options);
      completedSvg = true;
      return canvas;
    }
  );

  try {
    const picture = await browserScreenshotPort(document).capture({
      signal: abort.signal,
    });
    expect(picture).toBeNull();
    expect(completedSvg).toBe(false);
    expect(document.querySelector('iframe[id^="__SANDBOX__"]')).toBeNull();
  } finally {
    clock.mockRestore();
    render.mockRestore();
  }
});
