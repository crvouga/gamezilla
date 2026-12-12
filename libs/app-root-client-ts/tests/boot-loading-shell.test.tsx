import { expect, test } from 'bun:test';
import { BootLoadingShell } from '@libs/app-root-client-ts/boot-loading-shell';
import {
  BrowserOpening,
  OpeningContent,
  useBrowserOpening,
} from '@libs/app-root-client-ts/browser-opening';
import { IdentityBootScreenView } from '@libs/app-root-client-ts/identity-boot-screen-view';
import { OpeningRoute } from '@libs/app-root-client-ts/opening-route';
import { setupI18n } from '@lingui/core';
import {
  DeferredFallback,
  deferredComponent,
} from '@pkgs/async-root-client-ts/deferred-component';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { I18nProvider } from '@pkgs/lingui-solid-client-ts/runtime';
import {
  observeQueryRead,
  resolveScreenQueryOpening,
  ScreenQueryOpening,
} from '@pkgs/sync-engine-client-ts/screen-query-opening';
import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import { SpinnerProvider } from '@pkgs/ui-root-client-ts/spinner-context';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { render, waitFor } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { createSignal, flush, Loading, Show, useContext } from 'solid-js';

function PassiveActivity(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const opening = useBrowserOpening();
  return (
    <SpinnerProvider quietActivity={opening?.quietActivity}>
      {props.children}
    </SpinnerProvider>
  );
}

function openDocument(content: () => JSX.Element) {
  const shell = document.createElement('div');
  shell.dataset['startupShell'] = '';
  const root = document.createElement('div');
  document.body.append(shell, root);
  const time = createHarnessClock();
  const i18n = setupI18n({ locale: 'en', messages: { en: {} } });
  const view = render(
    () => (
      <ClockProvider clock={time.clock} timers={time.timers}>
        <I18nProvider i18n={i18n}>
          <ThemeProvider>
            <BrowserOpening root={root} timers={time.timers}>
              <PassiveActivity>{content()}</PassiveActivity>
            </BrowserOpening>
          </ThemeProvider>
        </I18nProvider>
      </ClockProvider>
    ),
    { container: root }
  );
  const dispose = () => {
    view.unmount();
    shell.remove();
    root.remove();
  };
  const settle = (): void => {
    flush();
    time.clock.advance(0);
    flush();
  };
  return { view, shell, dispose, settle };
}

test('the app stays hidden behind the canvas until its route commits, then shows without a spinner (regression: boot-spinner-size-jump)', () => {
  const [ready, setReady] = createSignal(false);
  const [working, setWorking] = createSignal(false);
  const { view, shell, dispose, settle } = openDocument(() => (
    <Show when={ready()} fallback={<BootLoadingShell />}>
      <OpeningContent>
        <button data-testid="space-start" onClick={() => setWorking(true)}>
          New space
        </button>
        <LoadingState caption="Reading your spaces" />
        <Show when={working()}>
          <LoadingState caption="Starting space" />
        </Show>
      </OpeningContent>
    </Show>
  ));
  try {
    expect(shell.isConnected).toBe(true);
    expect(view.container.querySelector('svg')).toBeNull();
    setReady(true);
    flush();
    expect(shell.isConnected).toBe(true);
    settle();
    expect(shell.isConnected).toBe(false);
    const live = view.getByRole('button', { name: 'New space' });
    expect(view.getByRole('status').textContent).toBe('Reading your spaces');
    expect(
      view.container.querySelector('[data-activity-indicator]')
    ).toBeNull();
    live.click();
    flush();
    expect(
      view.container.querySelectorAll('[data-activity-indicator]')
    ).toHaveLength(1);
  } finally {
    dispose();
  }
});

test('a failed identity hands the opening document to recovery', () => {
  const [stuck, setStuck] = createSignal(false);
  const { view, shell, dispose, settle } = openDocument(() => (
    <IdentityBootScreenView
      status={stuck() ? 'stuck' : 'pending'}
      onReload={() => {}}
    />
  ));
  try {
    expect(shell.isConnected).toBe(true);
    setStuck(true);
    settle();
    expect(shell.isConnected).toBe(false);
    expect(
      view.getByRole('button', { name: 'Reload app' })
    ).toBeInTheDocument();
  } finally {
    dispose();
  }
});

function AfterReveal(props: { readonly onReveal: () => void }): JSX.Element {
  useBrowserOpening()?.afterReveal(props.onReveal);
  return null;
}

test('work deferred out of the opening starts only once the app has replaced it', () => {
  const [ready, setReady] = createSignal(false);
  const revealed: boolean[] = [];
  const { shell, dispose, settle } = openDocument(() => (
    <>
      <AfterReveal onReveal={() => revealed.push(shell.isConnected)} />
      <Show when={ready()}>
        <OpeningContent>
          <p>Spaces</p>
        </OpeningContent>
      </Show>
    </>
  ));
  try {
    flush();
    expect(revealed).toEqual([]);
    setReady(true);
    flush();
    expect(revealed).toEqual([]);
    settle();
    expect(revealed).toEqual([false]);
  } finally {
    dispose();
  }
});

test('a wait after the opening shows the activity indicator, never bare text (regression: loading-shell-text-flash)', () => {
  const time = createHarnessClock();
  const i18n = setupI18n({ locale: 'en', messages: { en: {} } });
  const view = render(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <I18nProvider i18n={i18n}>
        <ThemeProvider>
          <SpinnerProvider>
            <BootLoadingShell />
          </SpinnerProvider>
        </ThemeProvider>
      </I18nProvider>
    </ClockProvider>
  ));
  try {
    expect(
      view.container.querySelectorAll('[data-activity-indicator]')
    ).toHaveLength(1);
    expect(
      view.container.querySelector('[data-component="LoadingState"]')
    ).not.toBeNull();
  } finally {
    view.unmount();
  }
});

test('the first route stays behind the shell until its deferred module commits', async () => {
  const module = Promise.withResolvers<{ default: () => JSX.Element }>();
  const Route = deferredComponent(() => module.promise);
  const { view, shell, dispose, settle } = openDocument(() => (
    <Loading fallback={<BootLoadingShell />}>
      <OpeningContent>
        <DeferredFallback value={() => <BootLoadingShell />}>
          <OpeningRoute path="/profile" screen={Route} />
        </DeferredFallback>
      </OpeningContent>
    </Loading>
  ));
  try {
    flush();
    expect(shell.isConnected).toBe(true);
    module.resolve({ default: () => <h1>Profile</h1> });
    await waitFor(() => {
      settle();
      expect(shell.isConnected).toBe(false);
    });
    expect(view.getByRole('heading').textContent).toBe('Profile');
  } finally {
    dispose();
  }
});

test('Profile waits for its first query snapshot inside the tab deck', async () => {
  let answered = false;
  let notify = () => {};
  function Profile(): JSX.Element {
    const timers = resolveScreenQueryOpening(useContext(ScreenQueryOpening));
    const read = observeQueryRead(
      (onChange) => {
        notify = onChange;
        return () => {};
      },
      () => answered,
      timers
    );
    const name = () => {
      read();
      return answered ? 'Taylor' : 'Loading Profile';
    };
    return <h1>{name()}</h1>;
  }
  const { view, shell, dispose, settle } = openDocument(() => (
    <Loading fallback={<BootLoadingShell />}>
      <OpeningContent>
        <OpeningRoute path="/profile" screen={Profile} />
      </OpeningContent>
    </Loading>
  ));
  try {
    flush();
    expect(shell.isConnected).toBe(true);
    answered = true;
    notify();
    await waitFor(() => {
      settle();
      expect(shell.isConnected).toBe(false);
    });
    expect(view.getByRole('heading').textContent).toBe('Taylor');
  } finally {
    dispose();
  }
});
