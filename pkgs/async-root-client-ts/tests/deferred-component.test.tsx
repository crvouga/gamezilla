import { describe, expect, test } from 'bun:test';
import {
  DeferredFallback,
  deferredComponent,
} from '@pkgs/async-root-client-ts/deferred-component';
import { prefetchDeferred } from '@pkgs/async-root-shared-ts/deferred';
import { render, screen, waitFor } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { Errored, Loading } from 'solid-js';

function Screen(props: { readonly name: string }): JSX.Element {
  return <h1>{props.name}</h1>;
}

function controlledModule() {
  let attempts = 0;
  let settle: { resolve: () => void; reject: (error: Error) => void } = {
    resolve: () => undefined,
    reject: () => undefined,
  };
  const load = () => {
    attempts++;
    return new Promise<{ readonly Screen: typeof Screen }>(
      (resolve, reject) => {
        settle = {
          resolve: () => resolve({ Screen }),
          reject,
        };
      }
    );
  };
  return {
    load,
    attempts: () => attempts,
    arrive: () => settle.resolve(),
    fail: (error: Error) => settle.reject(error),
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function renderUnderErrorBoundary(
  load: () => Promise<{ readonly Screen: typeof Screen }>
): void {
  const Deferred = deferredComponent(load, 'Screen');
  render(() => (
    <Errored
      fallback={(error, reset) => (
        <button type="button" onClick={reset}>
          {errorMessage(error())}
        </button>
      )}
    >
      <Loading fallback={<p>Loading</p>}>
        <Deferred name="Profile" />
      </Loading>
    </Errored>
  ));
}

describe('deferredComponent', () => {
  test('shows the loading state until its module arrives', async () => {
    const module = controlledModule();
    const Deferred = deferredComponent(module.load, 'Screen');
    render(() => (
      <Loading fallback={<p>Loading</p>}>
        <Deferred name="Space" />
      </Loading>
    ));
    expect(screen.getByText('Loading')).toBeInTheDocument();
    module.arrive();
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Space' })).toBeInTheDocument()
    );
  });

  test('renders at once when prefetched before it is reached', async () => {
    const module = controlledModule();
    const Deferred = deferredComponent(module.load, 'Screen');
    const prefetched = prefetchDeferred();
    module.arrive();
    await prefetched;
    render(() => (
      <Loading fallback={<p>Loading</p>}>
        <Deferred name="Settings" />
      </Loading>
    ));
    expect(
      screen.getByRole('heading', { name: 'Settings' })
    ).toBeInTheDocument();
    expect(screen.queryByText('Loading')).toBeNull();
    expect(module.attempts()).toBe(1);
  });

  test('a failed load reaches the error boundary, and trying again reloads it', async () => {
    const module = controlledModule();
    renderUnderErrorBoundary(module.load);
    module.fail(new Error('Failed to fetch dynamically imported module'));
    const retry = await screen.findByRole('button', {
      name: 'Failed to fetch dynamically imported module',
    });
    retry.click();
    await waitFor(() => expect(module.attempts()).toBe(2));
    module.arrive();
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: 'Profile' })
      ).toBeInTheDocument()
    );
  });
});

test('under DeferredFallback renders loading screen immediately without suspending, then swaps on arrival', async () => {
  const module = controlledModule();
  const Deferred = deferredComponent(module.load, 'Screen');
  render(() => (
    <DeferredFallback value={() => <p>Downloading screen…</p>}>
      <Deferred name="Account" />
    </DeferredFallback>
  ));
  expect(screen.getByText('Downloading screen…')).toBeInTheDocument();
  module.arrive();
  await waitFor(() =>
    expect(screen.getByRole('heading', { name: 'Account' })).toBeInTheDocument()
  );
});

test('a screen can preload its board before the player opens it offline', async () => {
  const module = controlledModule();
  const Board = deferredComponent(module.load, 'Screen');
  const ready = Board.preload();
  module.arrive();
  await ready;

  render(() => <Board name="Board" />);
  expect(screen.getByRole('heading', { name: 'Board' })).toBeInTheDocument();
  expect(module.attempts()).toBe(1);
});

test('inline deferred slots with an explicit empty fallback never render the route boot spinner', async () => {
  const module = controlledModule();
  const Slot = deferredComponent(module.load, 'Screen', {
    fallback: () => null,
  });
  render(() => (
    <DeferredFallback
      value={() => <p data-testid="boot-loading">Opening saved data…</p>}
    >
      <Slot name="FriendRequests" />
    </DeferredFallback>
  ));
  expect(screen.queryByTestId('boot-loading') === null).toBe(true);
  module.arrive();
  await waitFor(() =>
    expect(
      screen.getByRole('heading', { name: 'FriendRequests' })
    ).toBeInTheDocument()
  );
});
