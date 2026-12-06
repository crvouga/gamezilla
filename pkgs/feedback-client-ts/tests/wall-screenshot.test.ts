import { expect, spyOn, test } from 'bun:test';
import * as screenshotLibrary from 'modern-screenshot';
import { SCREENSHOT_DEADLINE_MS } from '../src/controller';
import { browserScreenshotPort } from '../src/wall-screenshot';

test('asset waits and WebKit redraws leave time to attach the screenshot', async () => {
  const canvas = document.createElement('canvas');
  const received: { options?: screenshotLibrary.Options | undefined } = {};
  const encode = spyOn(canvas, 'toBlob').mockImplementation((callback) => {
    callback(new Blob(['capture'], { type: 'image/jpeg' }));
  });
  const render = spyOn(screenshotLibrary, 'domToCanvas').mockImplementation(
    async (_node, options?: screenshotLibrary.Options) => {
      received.options = options;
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
    encode.mockRestore();
  }
});
