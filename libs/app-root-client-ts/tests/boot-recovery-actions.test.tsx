import { afterEach, expect, test } from 'bun:test';
import { LocalDatabaseBootErrorScreenView } from '@libs/app-root-client-ts/boot-error-screen-view';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { OverlayPortalProvider } from '@pkgs/ui-root-client-ts/overlay-portal';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, fireEvent, screen, waitFor } from '@solidjs/testing-library';

afterEach(cleanup);

function mount(
  onReload: () => void,
  onReset: () => Promise<void>,
  failure: { kind: 'otherTab' | 'failed'; message: string } = {
    kind: 'otherTab',
    message: 'E_LEADER_LOST',
  }
) {
  const time = createHarnessClock();
  renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <OverlayPortalProvider>
          <SurfaceStackProvider>
            <LocalDatabaseBootErrorScreenView
              kind={failure.kind}
              message={failure.message}
              onReload={onReload}
              onReset={onReset}
              onReportBug={() => undefined}
            />
          </SurfaceStackProvider>
        </OverlayPortalProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
}

// regression: boot-recovery-reset-without-confirmation
test('another-tab recovery reloads without resetting and confirms a destructive reset', async () => {
  let reloads = 0;
  let resets = 0;
  mount(
    () => {
      reloads += 1;
    },
    async () => {
      resets += 1;
    }
  );
  fireEvent.click(screen.getByRole('button', { name: 'Reload app' }));
  expect(reloads).toBe(1);
  expect(resets).toBe(0);
  fireEvent.click(screen.getByRole('button', { name: 'Reset local data' }));
  expect(screen.getByText(/Changes that have not synced/)).toBeTruthy();
  expect(resets).toBe(0);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(resets).toBe(0);
  fireEvent.click(screen.getByRole('button', { name: 'Reset local data' }));
  fireEvent.click(screen.getByRole('button', { name: 'Reset and reload' }));
  await waitFor(() => expect(resets).toBe(1));
});

// regression: boot-recovery-reset-without-confirmation
test('a refused local reset stays visible and can be retried', async () => {
  let calls = 0;
  mount(
    () => undefined,
    async () => {
      calls += 1;
      throw new Error('Local storage is still busy');
    }
  );
  fireEvent.click(screen.getByRole('button', { name: 'Reset local data' }));
  fireEvent.click(screen.getByRole('button', { name: 'Reset and reload' }));
  await screen.findByText('Could not reset local data');
  expect(calls).toBe(1);
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => expect(calls).toBe(2));
});

test('a local database that failed to open says what happened in plain words and keeps the technical reason after them', () => {
  // regression: boot-failure-shows-only-technical-message
  mount(
    () => undefined,
    () => Promise.resolve(),
    { kind: 'failed', message: 'RPC timed out for op "connect"' }
  );
  const text = document.body.textContent ?? '';
  expect(text).toContain('could not open its saved data');
  expect(text).toContain('reloading keeps your local data');
  expect(text).toContain('RPC timed out for op "connect"');
  expect(screen.getByText('Reload app')).toBeTruthy();
});
