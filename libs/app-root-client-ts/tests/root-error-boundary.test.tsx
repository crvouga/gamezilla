import { afterEach, expect, spyOn, test } from 'bun:test';
import { AppThemeProvider } from '@libs/app-root-client-ts/app-theme-provider';
import { RootErrorBoundary } from '@libs/app-root-client-ts/root-error-boundary';
import { i18n } from '@lingui/core';
import { type Tracer, trace } from '@opentelemetry/api';
import { auditTree, formatFailure } from '@pkgs/a11y-shared-ts/audit';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { createRecordingClipboard } from '@pkgs/device-shared-ts/clipboard';
import { createMotionPreference } from '@pkgs/device-shared-ts/motion-preference';
import { KvImplInMemory } from '@pkgs/kv-root-shared-ts/impl-in-memory';
import { I18nProvider } from '@pkgs/lingui-solid-client-ts/runtime';
import { TestViewportProvider } from '@pkgs/ui-root-client-ts/test-viewport';
import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { createSignal, flush } from 'solid-js';

const FAILURE =
  'useAuthModals: AuthModalsProvider missing — wrap with AppProviders';

afterEach(cleanup);

function mountCrash(copy?: (text: string) => Promise<void>) {
  const harness = createHarnessClock();
  const departures: (() => void)[] = [];
  const clipboard = createRecordingClipboard();
  const [broken, setBroken] = createSignal(true);
  function Contents(): JSX.Element {
    return (
      <RootErrorBoundary
        copyError={copy ?? clipboard.writeText}
        goToSpaces={(reset) => departures.push(reset)}
      >
        {(() => {
          if (broken()) throw new Error(FAILURE);
          return <p>Recovered screen</p>;
        })()}
      </RootErrorBoundary>
    );
  }
  const view = render(() => (
    <I18nProvider i18n={i18n}>
      <ClockProvider clock={harness.clock} timers={harness.timers}>
        <TestViewportProvider value={{ width: 320, height: 480 }}>
          <AppThemeProvider
            kv={new KvImplInMemory()}
            motion={createMotionPreference()}
          >
            <Contents />
          </AppThemeProvider>
        </TestViewportProvider>
      </ClockProvider>
    </I18nProvider>
  ));
  return { ...view, harness, clipboard, departures, setBroken };
}

// regression: crash-screen-hardcoded-theme
test('a provider crash retains the product surface and recovery controls', () => {
  const view = mountCrash();
  flush();
  const alert = screen.getByRole('alert');
  const root = alert.closest('[data-component="RootErrorBoundary"]');
  expect(root?.closest('[data-component="ThemeProvider"]')).toBeTruthy();
  expect(root?.classList.contains('bg-background')).toBe(false);
  expect(
    screen.getByRole('heading', { name: 'Something went wrong' })
  ).toBeTruthy();
  const disclosure = screen.getByRole('button', { name: 'Error details' });
  expect(disclosure.getAttribute('aria-expanded')).toBe('false');
  expect(screen.queryByRole('region', { name: 'Error message' })).toBeNull();
  fireEvent.click(disclosure);
  expect(
    screen.getByRole('region', { name: 'Error message' }).textContent
  ).toContain(FAILURE);
  expect(screen.getByRole('button', { name: 'Reload app' })).toBeTruthy();
  expect(screen.queryByText(/^Reference:/)).toBeNull();
  view.setBroken(false);
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByText('Recovered screen')).toBeTruthy();
});

test('copies diagnostic text, says so in a toast, and releases its timer when recovered', async () => {
  const view = mountCrash();
  fireEvent.click(screen.getByRole('button', { name: 'Copy error' }));
  await Promise.resolve();
  flush();
  expect(view.clipboard.last()).toBe(
    `Something went wrong\n\n${FAILURE}\n\nVersion: 1.0.0`
  );
  expect(screen.getByTestId('toast').textContent).toContain(
    'Error details copied'
  );
  expect(
    screen.getByRole('button', { name: 'Copy error' }).textContent
  ).toContain('Copy error');
  expect(screen.queryByRole('button', { name: 'Copied' })).toBeNull();
  expect(auditTree(document.body).map(formatFailure)).toEqual([]);
  view.harness.clock.advance(5000);
  flush();
  expect(view.harness.clock.pendingOneShotCount()).toBe(0);
  fireEvent.click(screen.getByRole('button', { name: 'Copy error' }));
  await Promise.resolve();
  flush();
  expect(view.harness.clock.pendingOneShotCount()).toBe(1);
  view.setBroken(false);
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(view.harness.clock.pendingOneShotCount()).toBe(0);
});

// regression: crash-copy-rejection
test('a denied clipboard write keeps recovery usable and toasts the failure', async () => {
  let attempts = 0;
  mountCrash(() => {
    attempts += 1;
    return attempts === 1
      ? Promise.reject(new Error('Clipboard access denied'))
      : Promise.resolve();
  });
  fireEvent.click(screen.getByRole('button', { name: 'Copy error' }));
  await Promise.resolve();
  flush();
  expect(screen.getByTestId('toast').textContent).toContain('Couldn’t copy');
  expect(screen.queryByText('Error details copied')).toBeNull();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Copy error' }));
  await Promise.resolve();
  flush();
  expect(attempts).toBe(2);
  expect(screen.getByTestId('toast').textContent).toContain(
    'Error details copied'
  );
});

test('reload invokes the host reload action', () => {
  const reload = spyOn(globalThis.location, 'reload').mockReturnValue(
    undefined
  );
  try {
    mountCrash();
    fireEvent.click(screen.getByRole('button', { name: 'Reload app' }));
    expect(reload).toHaveBeenCalledTimes(1);
  } finally {
    reload.mockRestore();
  }
});

test('a clipboard write settling after recovery leaves no feedback timer', async () => {
  const pending = Promise.withResolvers<undefined>();
  const view = mountCrash(() => pending.promise);
  fireEvent.click(screen.getByRole('button', { name: 'Copy error' }));
  expect(
    screen.getByRole<HTMLButtonElement>('button', { name: 'Copy error' })
      .disabled
  ).toBe(true);
  view.setBroken(false);
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  pending.resolve(undefined);
  await pending.promise;
  expect(view.harness.clock.pendingOneShotCount()).toBe(0);
  expect(screen.getByText('Recovered screen')).toBeTruthy();
});

// regression: crash-screen-no-way-out
test('a screen that crashes again on Try again still offers a way to Spaces', () => {
  const view = mountCrash();
  expect(screen.getByRole('alert').textContent).toContain(
    'Anything already saved on this device is kept'
  );
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(screen.getByRole('alert')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Go to Spaces' }));
  expect(view.departures).toHaveLength(1);
  view.setBroken(false);
  view.departures[0]?.();
  flush();
  expect(screen.getByText('Recovered screen')).toBeTruthy();
});

const TRACE_ID = '4bf92f3577b34da6a3ce929d0e0e4736';

function installTracer(): void {
  const span = () =>
    trace.wrapSpanContext({
      traceId: TRACE_ID,
      spanId: '00f067aa0ba902b7',
      traceFlags: 1,
    });
  const tracer: Tracer = {
    startSpan: span,
    startActiveSpan: () => {
      throw new Error('startActiveSpan is not used by this test');
    },
  };
  trace.setGlobalTracerProvider({ getTracer: () => tracer });
}

// regression: crash-screen-no-way-out
test('the crash reference is visible and the copied text carries it without the stack', async () => {
  installTracer();
  try {
    const view = mountCrash();
    const reference = screen.getByText(`Reference: ${TRACE_ID}`);
    expect(reference.closest('details')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Copy error' }));
    await Promise.resolve();
    flush();
    flush();
    expect(view.clipboard.last()).toBe(
      `Something went wrong\n\n${FAILURE}\n\nReference: ${TRACE_ID}\n\nVersion: 1.0.0`
    );
  } finally {
    trace.disable();
  }
});
