// @io-wall-ok environment dynamic

import './register';
import { afterEach, expect, mock } from 'bun:test';
import * as linguiCore from '@lingui/core';
import { setHarnessTaskCheckpoint } from '@pkgs/clock-shared-ts/harness-clock';

process.env['VITE_TEST_HOOKS'] = process.env['VITE_TEST_HOOKS'] ?? '1';

void mock.module('@lingui/core', () => linguiCore);
linguiCore.i18n.loadAndActivate({ locale: 'en', messages: {} });

const { default: _default, ...matchers } = await import(
  '@testing-library/jest-dom/matchers'
);
const { cleanup } = await import('@solidjs/testing-library');

expect.extend(matchers);

type DrainState = { draining: boolean; dispatchDepth: number };

function createDrainState(): DrainState {
  return { draining: false, dispatchDepth: 0 };
}

const drain = createDrainState();
const MAX_PROTOTYPE_DEPTH = 64;
const nativeQueueMicrotask = globalThis.queueMicrotask;
globalThis.queueMicrotask = (callback) => {
  nativeQueueMicrotask(() => {
    drain.draining = true;
    try {
      callback();
    } finally {
      drain.draining = false;
    }
  });
};
const { flush, getOwner } = await import('solid-js');
const SOLID_FRAME = /[\\/]@solidjs[\\/]signals[\\/]/;
function calledBySolid(): boolean {
  const limit = Error.stackTraceLimit;
  Error.stackTraceLimit = 64;
  try {
    return SOLID_FRAME.test(new Error('probe').stack ?? '');
  } finally {
    Error.stackTraceLimit = limit;
  }
}
function taskCheckpoint(): void {
  if (drain.draining || getOwner() !== null || calledBySolid()) return;
  drain.draining = true;
  try {
    flush();
  } finally {
    drain.draining = false;
  }
}
setHarnessTaskCheckpoint(taskCheckpoint);
function dispatchingPrototypes(): Set<object> {
  const found = new Set<object>();
  const visit = (start: unknown): void => {
    let prototype: unknown = start;
    for (
      let depth = 0;
      depth < MAX_PROTOTYPE_DEPTH &&
      typeof prototype === 'object' &&
      prototype !== null;
      depth++
    ) {
      if (Object.hasOwn(prototype, 'dispatchEvent')) found.add(prototype);
      prototype = Object.getPrototypeOf(prototype);
    }
  };
  for (const name of Object.getOwnPropertyNames(window)) {
    const value: unknown = Reflect.get(window, name);
    if (typeof value === 'function') visit(value.prototype);
  }
  visit(window);
  return found;
}
for (const prototype of dispatchingPrototypes()) {
  const dispatch: unknown = Reflect.get(prototype, 'dispatchEvent');
  if (typeof dispatch !== 'function') continue;
  Reflect.set(
    prototype,
    'dispatchEvent',
    function dispatchEvent(this: EventTarget, event: Event): unknown {
      const outer: unknown = Reflect.get(globalThis, 'event');
      Reflect.set(globalThis, 'event', event);
      drain.dispatchDepth += 1;
      try {
        const delivered: unknown = Reflect.apply(dispatch, this, [event]);
        return delivered;
      } finally {
        drain.dispatchDepth -= 1;
        Reflect.set(globalThis, 'event', outer);
        if (drain.dispatchDepth === 0) taskCheckpoint();
      }
    }
  );
}

afterEach(() => {
  cleanup();
});
