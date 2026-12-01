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

let draining = false;
const nativeQueueMicrotask = globalThis.queueMicrotask;
globalThis.queueMicrotask = (callback) => {
  nativeQueueMicrotask(() => {
    draining = true;
    try {
      callback();
    } finally {
      draining = false;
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
  if (draining || getOwner() !== null || calledBySolid()) return;
  draining = true;
  try {
    flush();
  } finally {
    draining = false;
  }
}
setHarnessTaskCheckpoint(taskCheckpoint);
let dispatchDepth = 0;
function dispatchingPrototypes(): Set<object> {
  const found = new Set<object>();
  const visit = (start: unknown): void => {
    for (
      let prototype: unknown = start;
      typeof prototype === 'object' && prototype !== null;
      prototype = Object.getPrototypeOf(prototype)
    ) {
      if (Object.hasOwn(prototype, 'dispatchEvent')) found.add(prototype);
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
      dispatchDepth += 1;
      try {
        const delivered: unknown = Reflect.apply(dispatch, this, [event]);
        return delivered;
      } finally {
        dispatchDepth -= 1;
        Reflect.set(globalThis, 'event', outer);
        if (dispatchDepth === 0) taskCheckpoint();
      }
    }
  );
}

afterEach(() => {
  cleanup();
});
