// @io-wall-ok timers

import { afterEach, expect, test } from 'bun:test';
import {
  compressedVideoName,
  pickVideoMimeType,
  planVideoCompression,
  VIDEO_COMPRESSION_LIMITS,
} from '../src/video-compression';
import { browserVideoCompressionPort } from '../src/wall-video';

type Restore = () => void;

const restores: Restore[] = [];

function patchProperty(
  target: object,
  key: PropertyKey,
  descriptor: PropertyDescriptor
): void {
  const previous = Object.getOwnPropertyDescriptor(target, key);
  Object.defineProperty(target, key, { configurable: true, ...descriptor });
  restores.push(() => {
    if (previous) Object.defineProperty(target, key, previous);
    else Reflect.deleteProperty(target, key);
  });
}

afterEach(() => {
  for (const restore of restores.splice(0).reverse()) restore();
  document.body.innerHTML = '';
});

function stubMediaRecorder(outputBytes: Uint8Array) {
  const recordedOptions: {
    mimeType?: string;
    videoBitsPerSecond?: number;
  }[] = [];

  class FakeMediaRecorder extends EventTarget {
    static isTypeSupported(mimeType: string): boolean {
      return mimeType === 'video/webm;codecs=vp9';
    }
    state: 'inactive' | 'recording' = 'inactive';
    constructor(
      _stream: MediaStream,
      init?: { mimeType?: string; videoBitsPerSecond?: number }
    ) {
      super();
      if (init) recordedOptions.push(init);
    }
    start(): void {
      this.state = 'recording';
    }
    stop(): void {
      if (this.state === 'inactive') return;
      this.state = 'inactive';
      const dataEvent = new Event('dataavailable');
      Object.defineProperty(dataEvent, 'data', {
        value: new Blob([outputBytes.slice()], {
          type: 'video/webm;codecs=vp9',
        }),
      });
      this.dispatchEvent(dataEvent);
      this.dispatchEvent(new Event('stop'));
    }
  }

  patchProperty(window, 'MediaRecorder', {
    writable: true,
    value: FakeMediaRecorder,
  });
  return { recordedOptions };
}

function stubMediaElements(options: {
  readonly width: number;
  readonly height: number;
  readonly duration: number;
  readonly holdUntilAbort?: boolean;
}) {
  const revoked: string[] = [];
  const stoppedTracks: number[] = [];
  const canvasSizes: { width: number; height: number }[] = [];

  patchProperty(window.URL, 'createObjectURL', {
    writable: true,
    value: () => 'blob:mock-video',
  });
  patchProperty(window.URL, 'revokeObjectURL', {
    writable: true,
    value: (url: string) => revoked.push(url),
  });
  patchProperty(HTMLVideoElement.prototype, 'readyState', { value: 1 });
  patchProperty(HTMLVideoElement.prototype, 'videoWidth', {
    value: options.width,
  });
  patchProperty(HTMLVideoElement.prototype, 'videoHeight', {
    value: options.height,
  });
  patchProperty(HTMLVideoElement.prototype, 'duration', {
    value: options.duration,
  });
  patchProperty(HTMLMediaElement.prototype, 'pause', {
    value: () => undefined,
  });
  patchProperty(HTMLMediaElement.prototype, 'load', { value: () => undefined });
  patchProperty(HTMLMediaElement.prototype, 'play', {
    value(this: HTMLVideoElement) {
      if (!options.holdUntilAbort) {
        queueMicrotask(() => this.dispatchEvent(new Event('ended')));
      }
      return Promise.resolve();
    },
  });
  patchProperty(HTMLCanvasElement.prototype, 'getContext', {
    value(this: HTMLCanvasElement) {
      return {
        drawImage: () => {
          canvasSizes.push({ width: this.width, height: this.height });
        },
      };
    },
  });
  patchProperty(HTMLCanvasElement.prototype, 'captureStream', {
    value: () => ({
      getTracks: () => [{ stop: () => stoppedTracks.push(1) }],
    }),
  });
  return { revoked, stoppedTracks, canvasSizes };
}

test('scales high-resolution landscape video down to 720p with even dimensions', () => {
  const plan = planVideoCompression({
    width: 2560,
    height: 1318,
    durationSeconds: 20,
    maxBytes: 25 * 1024 * 1024,
  });
  expect(plan).toEqual({
    width: 1280,
    height: 658,
    videoBitsPerSecond: VIDEO_COMPRESSION_LIMITS.maxBitrateBps,
    fps: VIDEO_COMPRESSION_LIMITS.defaultFps,
  });
});

test('preserves portrait orientation on phone recordings without upscaling small videos', () => {
  expect(
    planVideoCompression({
      width: 1170,
      height: 2532,
      durationSeconds: 15,
      maxBytes: 25 * 1024 * 1024,
    })
  ).toMatchObject({
    width: 590,
    height: 1280,
    fps: VIDEO_COMPRESSION_LIMITS.defaultFps,
  });
  expect(
    planVideoCompression({
      width: 640,
      height: 360,
      durationSeconds: 10,
      maxBytes: 25 * 1024 * 1024,
    })
  ).toMatchObject({ width: 640, height: 360 });
});

test('lowers bitrate and frame rate for tighter budgets and refuses impossibly long videos', () => {
  const tight = planVideoCompression({
    width: 1920,
    height: 1080,
    durationSeconds: 120,
    maxBytes: 6 * 1024 * 1024,
  });
  expect(tight?.fps).toBe(VIDEO_COMPRESSION_LIMITS.lowBitrateFps);
  expect(tight?.videoBitsPerSecond).toBeLessThan(600_000);
  expect(
    planVideoCompression({
      width: 1920,
      height: 1080,
      durationSeconds: VIDEO_COMPRESSION_LIMITS.maxDurationSeconds + 1,
      maxBytes: 25 * 1024 * 1024,
    })
  ).toBeNull();
  expect(
    planVideoCompression({
      width: 1920,
      height: 1080,
      durationSeconds: 100,
      maxBytes: 100_000,
    })
  ).toBeNull();
});

test('picks the first supported video container and rewrites the file extension safely', () => {
  expect(pickVideoMimeType((type) => type === 'video/webm;codecs=vp8')).toEqual(
    { mimeType: 'video/webm;codecs=vp8', extension: '.webm' }
  );
  expect(pickVideoMimeType(() => false)).toBeNull();
  expect(compressedVideoName('Screen Recording.MOV', '.mp4')).toBe(
    'Screen Recording.mp4'
  );
  expect(compressedVideoName('clip', '.webm')).toBe('clip.webm');
});

test('downscales and re-encodes an oversized video and releases browser resources', async () => {
  const encoded = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4]);
  const { recordedOptions } = stubMediaRecorder(encoded);
  const { revoked, stoppedTracks, canvasSizes } = stubMediaElements({
    width: 2560,
    height: 1440,
    duration: 20,
  });
  const result = await browserVideoCompressionPort(document).compress(
    {
      name: 'bug.mov',
      contentType: 'video/quicktime',
      size: 40 * 1024 * 1024,
      blob: () =>
        Promise.resolve(new Blob(['raw'], { type: 'video/quicktime' })),
    },
    { maxBytes: 25 * 1024 * 1024 }
  );
  expect(result).toEqual({
    name: 'bug.webm',
    contentType: 'video/webm',
    bytes: encoded,
  });
  expect(canvasSizes[0]).toEqual({ width: 1280, height: 720 });
  expect(recordedOptions[0]).toMatchObject({
    mimeType: 'video/webm;codecs=vp9',
    videoBitsPerSecond: VIDEO_COMPRESSION_LIMITS.maxBitrateBps,
  });
  expect(stoppedTracks).toHaveLength(1);
  expect(revoked).toEqual(['blob:mock-video']);
});

test('returns null when the encoded video still exceeds the size limit', async () => {
  stubMediaRecorder(new Uint8Array(2048));
  const { revoked } = stubMediaElements({
    width: 1920,
    height: 1080,
    duration: 10,
  });
  const result = await browserVideoCompressionPort(document).compress(
    {
      name: 'bug.mp4',
      contentType: 'video/mp4',
      size: 40 * 1024 * 1024,
      blob: () => Promise.resolve(new Blob(['raw'], { type: 'video/mp4' })),
    },
    { maxBytes: 1024 }
  );
  expect(result).toBeNull();
  expect(revoked).toEqual(['blob:mock-video']);
});

test('aborts in-flight compression cleanly and releases resources', async () => {
  stubMediaRecorder(new Uint8Array([1, 2, 3]));
  const { revoked, stoppedTracks } = stubMediaElements({
    width: 1920,
    height: 1080,
    duration: 10,
    holdUntilAbort: true,
  });
  const controller = new AbortController();
  const compressing = browserVideoCompressionPort(document).compress(
    {
      name: 'bug.mp4',
      contentType: 'video/mp4',
      size: 40 * 1024 * 1024,
      blob: () => Promise.resolve(new Blob(['raw'], { type: 'video/mp4' })),
    },
    { maxBytes: 25 * 1024 * 1024, signal: controller.signal }
  );
  setTimeout(() => controller.abort(), 5);
  expect(await compressing).toBeNull();
  expect(stoppedTracks).toHaveLength(1);
  expect(revoked).toEqual(['blob:mock-video']);
});

test('returns null when MediaRecorder is unavailable', async () => {
  patchProperty(window, 'MediaRecorder', { writable: true, value: undefined });
  const result = await browserVideoCompressionPort(document).compress(
    {
      name: 'bug.mp4',
      contentType: 'video/mp4',
      size: 40 * 1024 * 1024,
      blob: () => Promise.resolve(new Blob(['raw'], { type: 'video/mp4' })),
    },
    { maxBytes: 25 * 1024 * 1024 }
  );
  expect(result).toBeNull();
});
