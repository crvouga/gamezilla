import { describe, expect, test } from 'bun:test';
import {
  DRAFT_SAVE_DEBOUNCE_MS,
  SCREENSHOT_DEADLINE_MS,
} from '../src/controller';
import { createDevice, settle } from './support';

describe('screenshot cancellation', () => {
  test('aborts an in-flight screenshot capture when the deadline expires', async () => {
    const device = createDevice();
    let captureSignal: AbortSignal | undefined;
    device.capture = (options) => {
      captureSignal = options?.signal;
      return new Promise(() => undefined);
    };
    await device.controller.ready;
    await device.controller.open();
    expect(captureSignal?.aborted).toBe(false);
    device.clock.advance(SCREENSHOT_DEADLINE_MS);
    await device.controller.settled();
    expect(captureSignal?.aborted).toBe(true);
    expect(device.controller.state().screenshots).toHaveLength(0);
    expect(device.controller.state().adding).toBe(0);
  });

  test('aborts an in-flight screenshot capture when the draft is discarded', async () => {
    const device = createDevice();
    let captureSignal: AbortSignal | undefined;
    device.capture = (options) => {
      captureSignal = options?.signal;
      return new Promise(() => undefined);
    };
    await device.controller.ready;
    await device.controller.open();
    expect(captureSignal?.aborted).toBe(false);
    await device.controller.discard();
    expect(captureSignal?.aborted).toBe(true);
  });
});

describe('typing responsiveness', () => {
  test('debounces draft storage writes during rapid typing and flushes on pause or close', async () => {
    const device = createDevice();
    await device.controller.ready;
    await device.controller.open();
    await device.controller.settled();
    const originalPut = device.store.put.bind(device.store);
    let draftWrites = 0;
    device.store.put = (key, bytes, contentType) => {
      if (key === 'draft.json') draftWrites += 1;
      return originalPut(key, bytes, contentType);
    };
    let text = '';
    for (const letter of 'The bug report ui is laggy') {
      text += letter;
      device.controller.describe(text);
      device.clock.advance(20);
      await settle();
    }
    expect(draftWrites).toBe(0);
    device.clock.advance(DRAFT_SAVE_DEBOUNCE_MS);
    await settle();
    expect(draftWrites).toBe(1);

    device.controller.describe(`${text}!`);
    expect(draftWrites).toBe(1);
    device.controller.close();
    await settle();
    expect(draftWrites).toBe(2);
  });
});
