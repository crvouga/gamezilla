import { expect, test } from 'bun:test';
import {
  DefineBackButton,
  SpacesNavProvider,
} from '@libs/spaces-client-ts/spaces-nav-context';
import { eventConstructor } from '@pkgs/bun-test-solid-client-ts/native-event';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import {
  AppRouterProvider,
  useRouter,
} from '@pkgs/ui-root-client-ts/app-router';
import { browserHistory, createRouter } from '@solidjs/router';
import { fireEvent, screen, waitFor } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { createSignal, Show } from 'solid-js';

function Space(): JSX.Element {
  const [depth, setDepth] = createSignal(2);
  return (
    <SpacesNavProvider>
      <output>Space screen {depth()}</output>
      <Show when={depth() > 0}>
        <DefineBackButton onPress={() => setDepth((d) => d - 1)} />
      </Show>
    </SpacesNavProvider>
  );
}

// regression: space-device-back-leaves-space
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
    const WindowEvent = eventConstructor(window);
    const popState = (): boolean =>
      window.dispatchEvent(new WindowEvent('popstate'));
    const deviceBack = (): void => {
      window.history.back();
      popState();
    };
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

function Lobby(): JSX.Element {
  const router = useRouter();
  return (
    <>
      <output>Spaces lobby</output>
      <button type="button" onClick={() => router.push('/space/friday')}>
        Open space
      </button>
    </>
  );
}

// regression: space-device-back-flashes-lobby
test('device Back inside a space never lands on the lobby underneath it', async () => {
  const history = browserHistory();
  const original = history.get();
  history.set({ value: '/', replace: true, scroll: false });
  const Router = createRouter({
    history,
    routes: [
      { path: '/space/:id', component: Space },
      { path: '/', component: Lobby },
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
    fireEvent.click(await screen.findByRole('button', { name: 'Open space' }));
    await screen.findByText('Space screen 2');
    const WindowEvent = eventConstructor(window);
    const popState = (): boolean =>
      window.dispatchEvent(new WindowEvent('popstate'));
    const swipedBackOnto: string[] = [];
    const deviceBack = (): void => {
      window.history.back();
      swipedBackOnto.push(window.location.pathname);
      popState();
    };
    const settled = async (): Promise<void> => {
      await waitFor(() =>
        expect(window.location.pathname).toBe('/space/friday')
      );
      popState();
    };
    deviceBack();
    await screen.findByText('Space screen 1');
    await settled();
    deviceBack();
    await screen.findByText('Space screen 0');
    await settled();
    expect(swipedBackOnto).toEqual(['/space/friday', '/space/friday']);
    deviceBack();
    await waitFor(() => expect(window.location.pathname).toBe('/'));
    popState();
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
