import { afterEach, beforeEach, expect, test } from 'bun:test';
import { ListEndLoader } from '@pkgs/ui-root-client-ts/list-end-loader';
import { cleanup, screen } from '@solidjs/testing-library';
import { createSignal, flush, Show } from 'solid-js';
import { renderUi } from './render';

type Callback = (entries: readonly { isIntersecting: boolean }[]) => void;

type FakeObserver = {
  readonly callback: Callback;
  readonly options: IntersectionObserverInit | undefined;
  observed: Element | null;
  disconnected: boolean;
};

const observers: FakeObserver[] = [];
const original = globalThis.IntersectionObserver;

class RecordingObserver {
  readonly record: FakeObserver;
  constructor(callback: Callback, options?: IntersectionObserverInit) {
    this.record = { callback, options, observed: null, disconnected: false };
    observers.push(this.record);
  }
  observe(element: Element): void {
    this.record.observed = element;
  }
  disconnect(): void {
    this.record.disconnected = true;
  }
}

function live(): FakeObserver[] {
  return observers.filter((observer) => !observer.disconnected);
}

function scrollIntoReach(observer: FakeObserver): void {
  observer.callback([{ isIntersecting: true }]);
}

beforeEach(() => {
  observers.length = 0;
  Object.defineProperty(globalThis, 'IntersectionObserver', {
    configurable: true,
    value: RecordingObserver,
  });
});

afterEach(() => {
  cleanup();
  Object.defineProperty(globalThis, 'IntersectionObserver', {
    configurable: true,
    value: original,
  });
});

test('the end of a list is one spinner with a name, never a button', () => {
  renderUi(() => (
    <ListEndLoader
      loadedCount={8}
      onReach={() => undefined}
      label="Loading more packs"
    />
  ));
  expect(
    screen.getByRole('status', { name: 'Loading more packs' })
  ).toBeTruthy();
  expect(screen.queryAllByRole('button')).toEqual([]);
});

test('it asks for the next page when it nears the visible area, and not before', () => {
  let asked = 0;
  renderUi(() => (
    <ListEndLoader loadedCount={8} onReach={() => (asked += 1)} />
  ));
  const [observer] = live();
  expect(observer?.options?.rootMargin).toBe('100% 0px');
  observer?.callback([{ isIntersecting: false }]);
  expect(asked).toBe(0);
  if (observer) scrollIntoReach(observer);
  expect(asked).toBe(1);
});

test('rows arriving while it is still in view ask for the page after them', () => {
  const [count, setCount] = createSignal(8);
  let asked = 0;
  renderUi(() => (
    <ListEndLoader loadedCount={count()} onReach={() => (asked += 1)} />
  ));
  const [first] = live();
  if (first) scrollIntoReach(first);
  setCount(16);
  flush();
  expect(live()).toHaveLength(1);
  expect(observers[0]?.disconnected).toBe(true);
  const [second] = live();
  if (second) scrollIntoReach(second);
  expect(asked).toBe(2);
});

test('when the last page is in, the parent removes it and nothing keeps watching', () => {
  const [more, setMore] = createSignal(true);
  renderUi(() => (
    <Show when={more()}>
      <ListEndLoader
        loadedCount={8}
        onReach={() => undefined}
        dataSet={{ testid: 'end' }}
      />
    </Show>
  ));
  expect(screen.queryByTestId('end')).not.toBeNull();
  setMore(false);
  flush();
  expect(screen.queryByTestId('end')).toBeNull();
  expect(live()).toHaveLength(0);
});
