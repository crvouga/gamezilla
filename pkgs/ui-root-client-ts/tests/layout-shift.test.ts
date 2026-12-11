import { afterEach, beforeEach, expect, test } from 'bun:test';
import { AssertCrashError } from '@pkgs/assert-root-shared-ts/assert-crash-error';
import { registerCrashHandler } from '@pkgs/assert-root-shared-ts/crash';
import { ThrowingCrashHandler } from '@pkgs/assert-root-shared-ts/crash-handler-throwing';
import {
  installLayoutShiftAssertion,
  observeLayoutShifts,
} from '@pkgs/assert-root-shared-ts/layout-shift';

type Deliver = (entries: readonly unknown[]) => void;
type Page = { deliver: Deliver; readonly original: unknown };

function createPage(): Page {
  return { deliver: () => undefined, original: globalThis.PerformanceObserver };
}

const page = createPage();

class FakeObserver {
  static readonly supportedEntryTypes = ['layout-shift'];
  constructor(callback: (list: { getEntries(): readonly unknown[] }) => void) {
    page.deliver = (entries) => callback({ getEntries: () => entries });
  }
  observe(): void {
    return;
  }
  disconnect(): void {
    page.deliver = () => undefined;
  }
}

beforeEach(() => {
  Reflect.set(globalThis, 'PerformanceObserver', FakeObserver);
});
afterEach(() => {
  Reflect.set(globalThis, 'PerformanceObserver', page.original);
});

function shiftOf(node: Element, hadRecentInput = false) {
  return {
    value: 0.25,
    hadRecentInput,
    sources: [
      {
        node,
        previousRect: { x: 0, y: 10, width: 100, height: 20 },
        currentRect: { x: 0, y: 60, width: 100, height: 20 },
      },
    ],
  };
}

function named(testId: string): Element {
  const node = document.createElement('div');
  node.setAttribute('data-testid', testId);
  return node;
}

test('an unexpected shift crashes and names what moved, from where to where', () => {
  const remove = registerCrashHandler(new ThrowingCrashHandler());
  const uninstall = installLayoutShiftAssertion();
  try {
    expect(() => page.deliver([shiftOf(named('save-button'))])).toThrow(
      AssertCrashError
    );
    expect(() => page.deliver([shiftOf(named('save-button'))])).toThrow(
      'save-button 0,10,100,20 → 0,60,100,20'
    );
  } finally {
    uninstall();
    remove();
  }
});

test("a shift the person's own input caused is expected", () => {
  const seen: unknown[] = [];
  observeLayoutShifts((shift) => seen.push(shift));
  page.deliver([shiftOf(named('menu'), true)]);
  expect(seen).toEqual([]);
});

test('a shift Lighthouse rounds to zero passes', () => {
  const seen: unknown[] = [];
  observeLayoutShifts((shift) => seen.push(shift));
  page.deliver([{ ...shiftOf(named('label')), value: 0.0004 }]);
  expect(seen).toEqual([]);
});
