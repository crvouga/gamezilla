import { describe, expect, test } from 'bun:test';
import {
  deferredModule,
  prefetchDeferred,
} from '@pkgs/async-root-shared-ts/deferred';

describe('deferredModule', () => {
  test('loads once, then answers from what it loaded', async () => {
    let loads = 0;
    const words = deferredModule(async () => {
      loads++;
      return { list: 'AA' };
    });
    expect(words.peek()).toBeUndefined();
    const [first, second] = await Promise.all([words.load(), words.load()]);
    expect(first).toBe(second);
    expect(await words.load()).toBe(first);
    expect(words.peek()).toBe(first);
    expect(loads).toBe(1);
  });

  test('a failed load is retried by the next caller', async () => {
    let attempts = 0;
    const flaky = deferredModule(async () => {
      attempts++;
      if (attempts === 1) throw new Error('offline');
      return 'loaded';
    });
    await expect(flaky.load()).rejects.toThrow('offline');
    expect(flaky.peek()).toBeUndefined();
    expect(await flaky.load()).toBe('loaded');
    expect(attempts).toBe(2);
  });
});

describe('prefetchDeferred', () => {
  test('starts every declared load and settles past a failure', async () => {
    const started: string[] = [];
    const ok = deferredModule(async () => {
      started.push('ok');
      return 'ok';
    });
    const broken = deferredModule(async () => {
      started.push('broken');
      throw new Error('offline');
    });
    await prefetchDeferred();
    expect(started).toEqual(['ok', 'broken']);
    expect(ok.peek()).toBe('ok');
    expect(broken.peek()).toBeUndefined();
  });

  test('loads a module declared before it only once', async () => {
    let loads = 0;
    const once = deferredModule(async () => ++loads);
    expect(await once.load()).toBe(1);
    await prefetchDeferred();
    await prefetchDeferred();
    expect(loads).toBe(1);
  });
});
