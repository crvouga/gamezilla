import { expect, test } from 'bun:test';
import {
  createMediaQuery,
  type MediaQuerySource,
} from '@pkgs/ui-root-client-ts/media-query';
import { createRoot, flush } from 'solid-js';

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

  const { reduced, dispose } = createRoot((stop) => ({
    reduced: createMediaQuery(
      '(prefers-reduced-motion: reduce)',
      () => fakeMedia
    ),
    dispose: stop,
  }));
  expect(reduced()).toBe(false);
  current = true;
  for (const listener of listeners) listener();
  flush();
  expect(reduced()).toBe(true);
  current = false;
  for (const listener of listeners) listener();
  flush();
  expect(reduced()).toBe(false);
  dispose();
  expect(listeners.size).toBe(0);
});
