import { afterEach, expect, test } from 'bun:test';
import { toConfigurationDraft } from '@libs/synthetic-population-client-ts/synthetic-population-configuration';
import { SyntheticPopulationSettingsScreenView } from '@libs/synthetic-population-client-ts/synthetic-population-settings-screen-view';
import { SyntheticUserInspectorScreenView } from '@libs/synthetic-population-client-ts/synthetic-user-inspector-screen-view';
import { SyntheticUserReplayScreenView } from '@libs/synthetic-population-client-ts/synthetic-user-replay-screen-view';
import { DEFAULT_SYNTHETIC_POPULATION_CONFIG } from '@libs/synthetic-population-shared-ts/config';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { AppRouter } from '@pkgs/ui-root-client-ts/app-router';
import { StaticAppRouterProvider } from '@pkgs/ui-root-client-ts/app-router';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { ToastProvider } from '@pkgs/ui-root-client-ts/toaster';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { flush } from 'solid-js';

afterEach(cleanup);

const router: AppRouter = {
  push: () => undefined,
  replace: () => undefined,
  back: () => undefined,
  canGoBack: () => false,
};

function mount(screenView: () => JSX.Element): void {
  const harness = createHarnessClock();
  renderWithI18n(() => (
    <ClockProvider clock={harness.clock} timers={harness.timers}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <SurfaceStackProvider>
          <ToastProvider>
            <StaticAppRouterProvider router={router}>
              {screenView()}
            </StaticAppRouterProvider>
          </ToastProvider>
        </SurfaceStackProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
}

async function settle(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  flush();
}

function settingsView(onSave: () => Promise<void>): () => JSX.Element {
  return () => (
    <SyntheticPopulationSettingsScreenView
      ready
      loading={false}
      failed={false}
      onRetry={() => undefined}
      fields={toConfigurationDraft(DEFAULT_SYNTHETIC_POPULATION_CONFIG)}
      canSave
      onChangeField={() => undefined}
      onSave={onSave}
      onCancel={() => undefined}
    />
  );
}

test('a refused save is a toast with Try again; the Save button never changes its face', async () => {
  let saves = 0;
  mount(
    settingsView(() => {
      saves += 1;
      return saves === 1
        ? Promise.reject(new Error('refused'))
        : Promise.resolve();
    })
  );
  const save = screen.getByTestId('synthetic-population-save');
  fireEvent.click(save);
  await settle();

  expect(saves).toBe(1);
  expect(screen.getByTestId('toast').textContent).toContain(
    "Couldn't save population settings"
  );
  expect(save.textContent).toBe('Save synthetic population');

  fireEvent.click(screen.getByTestId('toast-retry'));
  await settle();

  expect(saves).toBe(2);
  expect(screen.getByTestId('toast').textContent).toBe(
    'Population settings saved'
  );
  expect(save.textContent).toBe('Save synthetic population');
});

function replayView(onReplay: () => Promise<void>): () => JSX.Element {
  return () => (
    <SyntheticUserReplayScreenView
      user={undefined}
      result={null}
      onReplay={onReplay}
    />
  );
}

test('a replay that worked says nothing: the table is the answer', async () => {
  mount(replayView(() => Promise.resolve()));
  fireEvent.click(screen.getByTestId('synthetic-population-replay'));
  await settle();

  expect(screen.queryByTestId('toast')).toBeNull();
});

test('a replay that failed is a toast with Try again', async () => {
  mount(replayView(() => Promise.reject(new Error('refused'))));
  fireEvent.click(screen.getByTestId('synthetic-population-replay'));
  await settle();

  expect(screen.getByTestId('toast').textContent).toContain(
    "Couldn't replay decisions"
  );
  expect(screen.queryByTestId('toast-retry')).not.toBeNull();
});

function inspectorView(onInspect: () => Promise<void>): () => JSX.Element {
  return () => (
    <SyntheticUserInspectorScreenView
      user={undefined}
      snapshot={null}
      loading={false}
      failed={false}
      onRefresh={() => undefined}
      onInspect={onInspect}
    />
  );
}

test('a requested capture is a toast; a refused one offers Try again', async () => {
  let requests = 0;
  mount(
    inspectorView(() => {
      requests += 1;
      return requests === 1
        ? Promise.reject(new Error('refused'))
        : Promise.resolve();
    })
  );
  fireEvent.click(screen.getByTestId('synthetic-population-inspect'));
  await settle();

  expect(screen.getByTestId('toast').textContent).toContain(
    "Couldn't request a capture"
  );

  fireEvent.click(screen.getByTestId('toast-retry'));
  await settle();

  expect(requests).toBe(2);
  expect(screen.getByTestId('toast').textContent).toBe('Capture requested');
});
