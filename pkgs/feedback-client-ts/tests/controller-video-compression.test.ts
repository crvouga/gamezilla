import { expect, test } from 'bun:test';
import {
  MAX_ATTACHMENT_BYTES,
  MAX_SCREENSHOT_BYTES,
  MAX_VIDEO_SOURCE_BYTES,
} from '@pkgs/feedback-shared-ts/bug-report';
import { chosenVideo, createDevice, PNG, settle } from './support';

test('an oversized video is compressed to fit and reaches the team', async () => {
  const device = createDevice();
  const compressedBytes = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 9, 8]);
  let seenCompressing = false;
  device.controller.subscribe(() => {
    if (device.controller.state().compressing) seenCompressing = true;
  });
  device.compressVideo = async (file, options) => {
    expect(file.name).toBe('screen.mov');
    expect(options.maxBytes).toBe(MAX_ATTACHMENT_BYTES);
    await settle();
    return {
      name: 'screen.webm',
      contentType: 'video/webm',
      bytes: compressedBytes,
    };
  };
  await device.controller.open();
  const read = () => Promise.reject(new Error('never read raw video bytes'));
  await device.controller.addFiles([
    {
      name: 'screen.mov',
      contentType: 'video/quicktime',
      size: 40 * 1024 * 1024,
      read,
      blob: () => Promise.resolve(new Blob(['raw'])),
    },
  ]);
  expect(seenCompressing).toBe(true);
  expect(device.controller.state().compressing).toBe(false);
  expect(device.controller.state().notice).toBeNull();
  expect(device.controller.state().attachments).toHaveLength(1);
  expect(device.controller.state().attachments[0]).toMatchObject({
    name: 'screen.webm',
    size: compressedBytes.byteLength,
  });
  device.controller.describe('The board froze');
  await device.controller.send();
  expect(device.sent[0]?.files.attachments).toEqual([
    {
      name: 'screen.webm',
      contentType: 'video/webm',
      bytes: compressedBytes,
    },
  ]);
});

test('a video over the raw source limit is refused before reading or compressing', async () => {
  const device = createDevice();
  let compressedCalled = false;
  device.compressVideo = () => {
    compressedCalled = true;
    return Promise.resolve(null);
  };
  await device.controller.open();
  const read = () => Promise.reject(new Error('never read'));
  await device.controller.addFiles([
    { ...chosenVideo('movie.mov'), size: MAX_VIDEO_SOURCE_BYTES + 1, read },
  ]);
  expect(compressedCalled).toBe(false);
  expect(device.controller.state().notice).toBe('attachment-too-large');
  expect(device.controller.state().attachments).toHaveLength(0);
});

test('a picture over 5 MB with no declared type is still refused as too large', async () => {
  const device = createDevice();
  await device.controller.open();
  const largePng = new Uint8Array(MAX_SCREENSHOT_BYTES + 1);
  largePng.set(PNG);
  await device.controller.addFiles([
    {
      name: 'board',
      contentType: '',
      size: largePng.byteLength,
      read: () => Promise.resolve(largePng),
    },
  ]);
  expect(device.controller.state().notice).toBe('too-large');
  expect(device.controller.state().screenshots).toHaveLength(1);
  expect(device.controller.state().attachments).toHaveLength(0);
});

test('discarding a draft aborts in-flight video compression without leaving a notice', async () => {
  const device = createDevice();
  let aborted = false;
  const finishRef: { resolve?: () => void } = {};
  device.compressVideo = (_file, options) =>
    new Promise((resolve) => {
      options.signal?.addEventListener('abort', () => {
        aborted = true;
        resolve(null);
      });
      finishRef.resolve = () =>
        resolve({
          name: 'late.webm',
          contentType: 'video/webm',
          bytes: new Uint8Array([1, 2, 3]),
        });
    });
  await device.controller.open();
  const adding = device.controller.addFiles([
    { ...chosenVideo('screen.mp4'), size: 40 * 1024 * 1024 },
  ]);
  await settle();
  expect(device.controller.state().compressing).toBe(true);
  await device.controller.discard();
  finishRef.resolve?.();
  await adding;
  expect(aborted).toBe(true);
  expect(device.controller.state().compressing).toBe(false);
  expect(device.controller.state().notice).toBeNull();
  expect(device.controller.state().attachments).toHaveLength(0);
});
