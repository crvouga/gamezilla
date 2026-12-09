import { describe, expect, test } from 'bun:test';
import { renderWithI18n as render } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import GameArenaExample from '@pkgs/game-board-ui-client-ts/disc-drop-board/game-arena.example';
import { GameActionButton } from '@pkgs/game-ui-client-ts/game-action-button';
import { GameCountdown } from '@pkgs/game-ui-client-ts/game-countdown';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { ToastProvider } from '@pkgs/ui-root-client-ts/toaster';
import { LOADING_FACE_DELAY_MS } from '@pkgs/ui-root-client-ts/use-mutation-button';
import { fireEvent, screen } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';

function countdownFollowsDeadline() {
  const { clock, timers } = createHarnessClock({ startMs: 100 });
  const [paused, setPaused] = createSignal<number | null>(null);
  const [deadline, setDeadline] = createSignal<number | null>(2600);
  const view = render(() => (
    <ClockProvider clock={clock} timers={timers}>
      <GameCountdown
        label="First move"
        deadline={deadline()}
        pausedAt={paused()}
      />
    </ClockProvider>
  ));
  expect(view.getByRole('timer').textContent).toBe('3');
  clock.advance(499);
  expect(view.getByRole('timer').textContent).toBe('3');
  clock.advance(1);
  expect(view.getByRole('timer').textContent).toBe('2');
  setPaused(clock.now());
  flush();
  expect(clock.pendingOneShotCount()).toBe(0);
  clock.advance(4000);
  expect(view.getByRole('timer').textContent).toBe('2');
  setPaused(null);
  flush();
  expect(view.getByRole('timer').textContent).toBe('0');
  expect(clock.pendingOneShotCount()).toBe(0);
  setDeadline(clock.now() + 3000);
  flush();
  expect(clock.pendingOneShotCount()).toBe(1);
  setDeadline(null);
  flush();
  expect(view.queryByRole('timer')).toBeNull();
  expect(clock.pendingOneShotCount()).toBe(0);
  setDeadline(clock.now() + 1000);
  flush();
  view.unmount();
  expect(clock.pendingOneShotCount()).toBe(0);
}

function exampleComposesRadioChoices() {
  const { clock, timers } = createHarnessClock({ startMs: 0 });
  const view = render(() => (
    <ClockProvider clock={clock} timers={timers}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <GameArenaExample />
      </ThemeProvider>
    </ClockProvider>
  ));
  const options = view
    .getAllByRole('radio')
    .filter(
      (input): input is HTMLInputElement => input instanceof HTMLInputElement
    );
  expect(options.filter((input) => input.checked)).toHaveLength(1);
  fireEvent.click(view.getByRole('radio', { name: '2 min Quick round' }));
  expect(options[0]?.checked).toBe(true);
  expect(options[1]?.checked).toBe(false);
  const disclosure = view.getByRole('button', { name: 'Round options' });
  expect(disclosure.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(disclosure);
  expect(disclosure.getAttribute('aria-expanded')).toBe('true');
  expect(
    document.getElementById(disclosure.getAttribute('aria-controls') ?? '')
  ).not.toBeNull();
  expect(view.queryByRole('dialog')).toBeNull();
  fireEvent.click(disclosure);
  expect(disclosure.getAttribute('aria-expanded')).toBe('false');
  view.unmount();
}

async function inlineCommandsPreventDoubleSubmission() {
  const { clock, timers } = createHarnessClock({ startMs: 0 });
  let submissions = 0;
  let reject: (reason: Error) => void = () => {};
  const view = render(() => (
    <ClockProvider clock={clock} timers={timers}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <ToastProvider>
          <GameActionButton
            title="Join round"
            operation={() => {
              submissions += 1;
              return new Promise<void>((_resolve, refuse) => {
                reject = refuse;
              });
            }}
          />
        </ToastProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
  const button = view.getByRole('button');
  if (!(button instanceof HTMLButtonElement))
    throw new Error('Expected the command to render a button');
  fireEvent.click(button);
  fireEvent.click(button);
  expect(submissions).toBe(1);
  expect(button.getAttribute('data-phase')).toBe('idle');
  clock.advance(LOADING_FACE_DELAY_MS);
  expect(button.getAttribute('data-phase')).toBe('loading');
  expect(button.disabled).toBe(true);
  fireEvent.click(button);
  expect(submissions).toBe(1);
  reject(new Error('Round is full'));
  await Promise.resolve();
  await Promise.resolve();
  flush();
  expect(button.disabled).toBe(false);
  expect(button.getAttribute('data-phase')).toBe('idle');
  expect(button.textContent).toContain('Join round');
  const toast = screen.getByTestId('toast');
  expect(toast.getAttribute('data-tone')).toBe('error');
  expect(toast.textContent).toContain("Couldn't do that");
  clock.advance(5000);
  expect(screen.queryByTestId('toast')).not.toBeNull();
  fireEvent.click(screen.getByTestId('toast-retry'));
  expect(submissions).toBe(2);
  expect(screen.queryByTestId('toast')).toBeNull();
  view.unmount();
}

async function commandsSaySuccessOnlyWhenAsked() {
  const { clock, timers } = createHarnessClock({ startMs: 0 });
  const view = render(() => (
    <ClockProvider clock={clock} timers={timers}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <ToastProvider>
          <GameActionButton
            title="Move"
            operation={() => Promise.resolve()}
            dataSet={{ testid: 'silent' }}
          />
          <GameActionButton
            title="Offer"
            successLabel="Offer sent"
            operation={() => Promise.resolve()}
            dataSet={{ testid: 'told' }}
          />
        </ToastProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
  fireEvent.click(view.getByTestId('silent'));
  await Promise.resolve();
  await Promise.resolve();
  flush();
  expect(screen.queryByTestId('toast')).toBeNull();
  expect(view.getByTestId('silent').getAttribute('data-phase')).toBe('idle');
  fireEvent.click(view.getByTestId('told'));
  await Promise.resolve();
  await Promise.resolve();
  flush();
  const toast = screen.getByTestId('toast');
  expect(toast.getAttribute('data-tone')).toBe('success');
  expect(toast.textContent).toContain('Offer sent');
  expect(view.getByTestId('told').textContent).toContain('Offer');
  expect(view.getByTestId('told').getAttribute('data-phase')).toBe('idle');
  view.unmount();
}

describe('game presentation contracts', () => {
  test(
    'countdown follows the deadline, freezes, resumes and releases its timer',
    countdownFollowsDeadline
  );
  test(
    'the example composes native radio choices and a labelled inline disclosure',
    exampleComposesRadioChoices
  );
  test(
    'a command shows a spinner while pending, refuses a second press, and reports a failure as a toast with Try again',
    inlineCommandsPreventDoubleSubmission
  );
  test(
    'a command is silent when the board answers it and tells its success in a toast otherwise',
    commandsSaySuccessOnlyWhenAsked
  );
});
