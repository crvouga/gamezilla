/** @jsxImportSource @solidjs/web */

import { describe, expect, test } from 'bun:test';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { prefetchDeferred } from '@pkgs/async-root-shared-ts/deferred';
import { render, screen, waitFor } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { Errored, Loading } from 'solid-js';

function Screen(props: { readonly name: string }): JSX.Element {
  return <h1>{props.name}</h1>;
}

/** A module whose arrival the test decides. */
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
    const Deferred = deferredComponent(module.load, 'Screen');
    render(() => (
      <Errored
        fallback={(error, reset) => (
          <button type="button" onClick={reset}>
            {String((error() as Error).message)}
          </button>
        )}
      >
        <Loading fallback={<p>Loading</p>}>
          <Deferred name="Profile" />
        </Loading>
      </Errored>
    ));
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
