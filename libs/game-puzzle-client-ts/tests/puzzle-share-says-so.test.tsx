import { afterEach, expect, test } from 'bun:test';
import { usePuzzleShare } from '@libs/game-puzzle-client-ts/use-puzzle-share';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { ClipboardProvider } from '@pkgs/device-client-ts/solid';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { ToastProvider } from '@pkgs/ui-root-client-ts/toaster';
import { cleanup, fireEvent, screen, waitFor } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';

afterEach(cleanup);

function ShareButton(): JSX.Element {
  const share = usePuzzleShare(() => 'puzzle-1');
  return (
    <button
      type="button"
      data-testid="share"
      onClick={() => share()?.onShare()}
    >
      Share puzzle link
    </button>
  );
}

type Clipboard = {
  readonly writeText: (text: string) => Promise<void>;
};

function mount(clipboard: Clipboard): void {
  const time = createHarnessClock();
  renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <ClipboardProvider value={clipboard}>
          <ToastProvider>
            <ShareButton />
          </ToastProvider>
        </ClipboardProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
}

test('a copied link says so in a toast; the share control keeps its words', async () => {
  const written: string[] = [];
  mount({
    writeText: async (text) => {
      written.push(text);
    },
  });
  fireEvent.click(screen.getByTestId('share'));
  await waitFor(() =>
    expect(screen.getByTestId('toast').textContent).toContain(
      'Puzzle link copied'
    )
  );
  expect(written).toHaveLength(1);
  expect(screen.getByTestId('share').textContent).toBe('Share puzzle link');
});

test('a link that could not be copied says so in a toast, whose retry copies again', async () => {
  let calls = 0;
  mount({
    writeText: async () => {
      calls += 1;
      if (calls === 1) throw new Error('blocked');
    },
  });
  fireEvent.click(screen.getByTestId('share'));
  await waitFor(() =>
    expect(screen.getByTestId('toast').textContent).toContain(
      "Couldn't copy the link"
    )
  );
  fireEvent.click(screen.getByTestId('toast-retry'));
  await waitFor(() =>
    expect(screen.getByTestId('toast').textContent).toContain(
      'Puzzle link copied'
    )
  );
  expect(calls).toBe(2);
});
