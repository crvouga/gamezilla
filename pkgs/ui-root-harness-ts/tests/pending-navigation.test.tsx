import { expect, mock, test } from 'bun:test';
import { eventConstructor } from '@pkgs/bun-test-solid-client-ts/native-event';
import {
  AppRouterProvider,
  useRouter,
} from '@pkgs/ui-root-client-ts/app-router';
import { Button } from '@pkgs/ui-root-client-ts/button';
import {
  StaticExternalUrlProvider,
  useOpenExternalUrl,
} from '@pkgs/ui-root-client-ts/external-url';
import {
  useConfirmNavigation,
  usePendingOperation,
} from '@pkgs/ui-root-client-ts/pending-navigation';
import { PendingNavigationConfirmation } from '@pkgs/ui-root-client-ts/pending-navigation-provider';
import { ResponsiveSurface } from '@pkgs/ui-root-client-ts/responsive-surface';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import {
  LOADING_FACE_DELAY_MS,
  useMutationButton,
} from '@pkgs/ui-root-client-ts/use-mutation-button';
import { createRouter, memoryHistory } from '@solidjs/router';
import { fireEvent, screen, waitFor } from '@solidjs/testing-library';
import { createSignal, onCleanup, Show } from 'solid-js';
import { renderUi } from './render';

function Editor(props: {
  operation: () => Promise<void>;
  dispose: () => void;
  hide: () => void;
}) {
  const router = useRouter();
  const confirmNavigation = useConfirmNavigation();
  const save = useMutationButton({
    operation: () => props.operation(),
    labels: {
      idle: 'Save',
      loading: 'Saving',
      success: 'Saved',
      error: 'Try again',
    },
  });
  onCleanup(() => props.dispose());
  return (
    <>
      <Button {...save.buttonProps} dataSet={{ testid: 'save' }} />
      <button type="button" onClick={() => router.push('/next')}>
        Next
      </button>
      <button type="button" onClick={() => confirmNavigation(props.hide)}>
        Close embedded editor
      </button>
      <a href="/next">Open next place</a>
    </>
  );
}

function BackgroundWork(props: { cancel: () => void }) {
  usePendingOperation(
    () => true,
    () => props.cancel()
  );
  return null;
}

function setup(inDialog = false, cancelBackground?: () => void) {
  let resolve: () => void = () => undefined;
  let reject: (error: Error) => void = () => undefined;
  const work = new Promise<void>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  const dispose = mock();
  const [shown, setShown] = createSignal(true);
  const Router = createRouter({
    routes: [
      {
        path: '/',
        component: () => (
          <Show when={shown()} fallback={<p>Embedded editor closed</p>}>
            <Show
              when={inDialog}
              fallback={
                <Editor
                  operation={() => work}
                  dispose={dispose}
                  hide={() => setShown(false)}
                />
              }
            >
              <ResponsiveSurface
                visible
                title="Editor"
                onClose={() => setShown(false)}
                closeDataSet={{ testid: 'close-editor' }}
              >
                <Editor
                  operation={() => work}
                  dispose={dispose}
                  hide={() => setShown(false)}
                />
              </ResponsiveSurface>
            </Show>
          </Show>
        ),
      },
      { path: '/next', component: () => <p>Next place</p> },
    ],
    history: memoryHistory(),
  });
  const rendered = renderUi(() => (
    <Router>
      {(props) => (
        <AppRouterProvider>
          <SurfaceStackProvider>
            <Show when={cancelBackground}>
              {(cancel) => <BackgroundWork cancel={cancel()} />}
            </Show>
            {props.children}
            <PendingNavigationConfirmation />
          </SurfaceStackProvider>
        </AppRouterProvider>
      )}
    </Router>
  ));
  return { ...rendered, resolve, reject, dispose };
}

function reloadIsBlocked(): boolean {
  const Event = eventConstructor(window);
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

async function startSaving(app: { clock: { advance: (ms: number) => void } }) {
  fireEvent.click(screen.getByTestId('save'));
  // The spinner shows only once the wait is long enough to notice.
  app.clock.advance(LOADING_FACE_DELAY_MS);
  await screen.findByRole('button', { name: 'Saving' });
}

test('staying keeps a pending mutation mounted and leaving disposes it only after confirmation', async () => {
  const app = setup();
  expect(reloadIsBlocked()).toBe(false);
  await startSaving(app);
  expect(reloadIsBlocked()).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(screen.getByTestId('pending-navigation-warning')).toBeInTheDocument();
  expect(app.dispose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByTestId('pending-navigation-stay'));
  expect(screen.queryByTestId('pending-navigation-warning')).toBeNull();
  expect(screen.getByRole('button', { name: 'Saving' })).toBeInTheDocument();
  expect(reloadIsBlocked()).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  fireEvent.click(screen.getByTestId('pending-navigation-leave'));
  expect(await screen.findByText('Next place')).toBeInTheDocument();
  expect(app.dispose).toHaveBeenCalledTimes(1);
  expect(reloadIsBlocked()).toBe(false);
  app.resolve();
});

test('embedded navigation keeps its owner alive until departure is confirmed', async () => {
  const app = setup();
  await startSaving(app);
  fireEvent.click(
    screen.getByRole('button', { name: 'Close embedded editor' })
  );
  expect(app.dispose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByTestId('pending-navigation-stay'));
  expect(app.dispose).not.toHaveBeenCalled();
  fireEvent.click(
    screen.getByRole('button', { name: 'Close embedded editor' })
  );
  fireEvent.click(screen.getByTestId('pending-navigation-leave'));
  expect(screen.getByText('Embedded editor closed')).toBeInTheDocument();
  expect(app.dispose).toHaveBeenCalledTimes(1);
  app.resolve();
});

test('router links also require confirmation while a mutation is pending', async () => {
  const app = setup();
  await startSaving(app);
  fireEvent.click(screen.getByRole('link', { name: 'Open next place' }));
  expect(screen.getByTestId('pending-navigation-warning')).toBeInTheDocument();
  expect(app.dispose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByTestId('pending-navigation-leave'));
  expect(await screen.findByText('Next place')).toBeInTheDocument();
  expect(app.dispose).toHaveBeenCalledTimes(1);
  app.resolve();
});

test('dismissing a dialog keeps its mutation mounted until departure is confirmed', async () => {
  const app = setup(true);
  await startSaving(app);
  fireEvent.click(screen.getByTestId('close-editor'));
  expect(app.dispose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByTestId('pending-navigation-stay'));
  expect(app.dispose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByTestId('close-editor'));
  fireEvent.click(screen.getByTestId('pending-navigation-leave'));
  expect(screen.getByText('Embedded editor closed')).toBeInTheDocument();
  expect(app.dispose).toHaveBeenCalledTimes(1);
  expect(reloadIsBlocked()).toBe(false);
  app.resolve();
});

test('closing a dialog cancels only work belonging to that dialog', async () => {
  const cancelBackground = mock();
  const app = setup(true, cancelBackground);
  await startSaving(app);
  fireEvent.click(screen.getByTestId('close-editor'));
  fireEvent.click(screen.getByTestId('pending-navigation-leave'));
  expect(app.dispose).toHaveBeenCalledTimes(1);
  expect(cancelBackground).not.toHaveBeenCalled();
  expect(reloadIsBlocked()).toBe(true);
  app.resolve();
});

test('closing an idle dialog does not interrupt work elsewhere', () => {
  const cancelBackground = mock();
  const app = setup(true, cancelBackground);
  fireEvent.click(screen.getByTestId('close-editor'));
  expect(app.dispose).toHaveBeenCalledTimes(1);
  expect(screen.queryByTestId('pending-navigation-warning')).toBeNull();
  expect(cancelBackground).not.toHaveBeenCalled();
  expect(reloadIsBlocked()).toBe(true);
  app.resolve();
});

test.each(['success', 'failure'] as const)(
  'reload protection clears after mutation %s',
  async (outcome) => {
    const app = setup();
    await startSaving(app);
    if (outcome === 'success') app.resolve();
    else app.reject(new Error('The save was refused.'));
    await screen.findByRole('button', {
      name: outcome === 'success' ? 'Saved' : 'Try again',
    });
    expect(reloadIsBlocked()).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Next place')).toBeInTheDocument();
    expect(screen.queryByTestId('pending-navigation-warning')).toBeNull();
  }
);

test('finishing during confirmation makes the requested departure safe', async () => {
  const app = setup();
  await startSaving(app);
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  app.resolve();
  expect(await screen.findByText('Next place')).toBeInTheDocument();
  expect(screen.queryByTestId('pending-navigation-warning')).toBeNull();
  expect(reloadIsBlocked()).toBe(false);
  expect(app.dispose).toHaveBeenCalledTimes(1);
});

function Checkout(props: { provider: Promise<string> }) {
  const openExternalUrl = useOpenExternalUrl();
  const subscribe = useMutationButton({
    operation: async (allowDeparture) => {
      const url = await props.provider;
      allowDeparture();
      await openExternalUrl(url);
    },
    labels: {
      idle: 'Subscribe',
      loading: 'Opening',
      success: 'Opened',
      error: 'Try again',
    },
  });
  return (
    <Button {...subscribe.buttonProps} dataSet={{ testid: 'subscribe' }} />
  );
}

// regression: billing-checkout-held-by-unload-guard
// regression: checkout-bypasses-other-pending-work
test.each([false, true])(
  'leaving for checkout protects concurrent work (%s)',
  async (background) => {
    let provide: (url: string) => void = () => undefined;
    const provider = new Promise<string>((resolve) => {
      provide = resolve;
    });
    // The browser dispatches `beforeunload` inside the call that leaves.
    const heldDepartures: boolean[] = [];
    const Router = createRouter({
      routes: [
        { path: '/', component: () => <Checkout provider={provider} /> },
      ],
      history: memoryHistory(),
    });
    const { clock } = renderUi(() => (
      <StaticExternalUrlProvider
        open={() => {
          heldDepartures.push(reloadIsBlocked());
          return Promise.resolve();
        }}
      >
        <Router>
          {(props) => (
            <AppRouterProvider>
              <SurfaceStackProvider>
                <Show when={background}>
                  <BackgroundWork cancel={() => undefined} />
                </Show>
                {props.children}
              </SurfaceStackProvider>
            </AppRouterProvider>
          )}
        </Router>
      </StaticExternalUrlProvider>
    ));
    fireEvent.click(screen.getByTestId('subscribe'));
    clock.advance(LOADING_FACE_DELAY_MS);
    await screen.findByRole('button', { name: 'Opening' });
    expect(reloadIsBlocked()).toBe(true);
    provide('https://provider.example/c/pay/cs_test_person');
    await waitFor(() => expect(heldDepartures).toEqual([background]));
  }
);
