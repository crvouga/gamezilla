import { expect, test } from 'bun:test';
import {
  createMediaQuery,
  type MediaQuerySource,
} from '@pkgs/ui-root-client-ts/media-query';
import { createRoot } from 'solid-js';

test('createMediaQuery updates when a plain change event is dispatched on the MediaQueryList', () => {
  let current = false;
  const listeners = new Set<() => void>();
  const fakeMedia: MediaQuerySource = {
    get matches() {
      return current;
    },
    addEventListener: (_type, fn) => {
      listeners.add(fn);
    },
    removeEventListener: (_type, fn) => {
      listeners.delete(fn);
    },
  };

  createRoot((dispose) => {
    const reduced = createMediaQuery(
      '(prefers-reduced-motion: reduce)',
      () => fakeMedia
    );
    expect(reduced()).toBe(false);
    current = true;
    for (const listener of listeners) listener();
    expect(reduced()).toBe(true);
    current = false;
    for (const listener of listeners) listener();
    expect(reduced()).toBe(false);
    dispose();
  });
  expect(listeners.size).toBe(0);
});
