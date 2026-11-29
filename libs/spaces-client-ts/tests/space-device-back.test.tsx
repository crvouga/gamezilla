/** @jsxImportSource @solidjs/web */
/** The phone's Back does what the space bar's Back does, on every screen. */

import { expect, test } from 'bun:test';
import {
  DefineBackButton,
  SpacesNavProvider,
} from '@libs/spaces-client-ts/spaces-nav-context';
import { eventConstructor } from '@pkgs/bun-test-solid-client-ts/native-event';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { AppRouterProvider } from '@pkgs/ui-root-client-ts/app-router';
import { browserHistory, createRouter } from '@solidjs/router';
import { screen, waitFor } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { createSignal, Show } from 'solid-js';

/** A space two screens deep: the games, a game's choices, a puzzle. */
function Space(): JSX.Element {
  const [depth, setDepth] = createSignal(2);
  return (
    <SpacesNavProvider>
      <output>Space screen {depth()}</output>
      {/* The list of games offers no Back of its own: Back leaves the space. */}
      <Show when={depth() > 0}>
        <DefineBackButton onPress={() => setDepth((d) => d - 1)} />
      </Show>
    </SpacesNavProvider>
  );
}

// regression: space-device-back-leaves-space — the phone's Back on a game's
// choices, a pack or a puzzle left the whole space for the Spaces lobby,
// while the space bar's Back on the same screen went up one screen.
test('device Back goes up one screen inside a space and leaves it only from the top', async () => {
  const history = browserHistory();
  const original = history.get();
  history.set({ value: '/space/friday', replace: true, scroll: false });
  const Router = createRouter({
    history,
    routes: [
      { path: '/space/:id', component: Space },
      { path: '/', component: () => <output>Spaces lobby</output> },
    ],
  });
  const rendered = renderWithI18n(() => (
    <Router>
      {(p) => (
        <AppRouterProvider documentHistory>{p.children}</AppRouterProvider>
      )}
    </Router>
  ));
  try {
    await screen.findByText('Space screen 2');
    // Happy DOM traverses history, while Bun owns the worker's window events.
    const WindowEvent = eventConstructor(window);
    const popState = (): boolean =>
      window.dispatchEvent(new WindowEvent('popstate'));
    const deviceBack = (): void => {
      window.history.back();
      popState();
    };
    /** The router puts the space's address back, which a browser announces. */
    const stayedInSpace = async (): Promise<void> => {
      await waitFor(() =>
        expect(window.location.pathname).toBe('/space/friday')
      );
      popState();
    };
    deviceBack();
    await screen.findByText('Space screen 1');
    await stayedInSpace();
    deviceBack();
    await screen.findByText('Space screen 0');
    await stayedInSpace();
    deviceBack();
    await screen.findByText('Spaces lobby');
  } finally {
    rendered.unmount();
    history.set({
      value: typeof original === 'string' ? original : original.value,
      replace: true,
      scroll: false,
    });
  }
});
