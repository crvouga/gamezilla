import { expect, test } from 'bun:test';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { OnDevice } from '../src/connect-four-device.example';
import { ConnectFourRematch } from '../src/connect-four-rematch';
import { settled } from './render';

test('a replay branch can cancel a pending bot, undo a loss and defend without altering the record', async () => {
  const { clock, timers } = createHarnessClock();
  let exits = 0;
  const view = renderWithI18n(() => (
    <OnDevice saved={{}}>
      <ClockProvider clock={clock} timers={timers}>
        <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
          <SurfaceStackProvider>
            <ConnectFourRematch
              position="c4:1:0616253"
              onExit={() => {
                exits++;
              }}
            />
          </SurfaceStackProvider>
        </ThemeProvider>
      </ClockProvider>
    </OnDevice>
  ));
  const click = async (id: string) => {
    view.getByTestId('rematch-' + id).click();
    await settled();
  };
  await settled();
  expect(view.container.textContent).toContain('From move 6');
  await click('hint');
  expect(view.container.textContent).toContain('Block the threat in column 4');
  expect(
    view.getByTestId('rematch-board-column-4').getAttribute('aria-label')
  ).toContain('Suggested move');
  await click('board-column-6');
  expect(view.container.textContent).toContain('Bot is thinking');
  await click('undo');
  clock.advance(500);
  await settled();
  expect(view.container.textContent).toContain('Your turn');
  await click('board-column-6');
  clock.advance(500);
  await settled();
  expect(view.container.textContent).toContain('The bot won');
  await click('undo');
  await click('board-column-4');
  clock.advance(500);
  await settled();
  expect(view.container.textContent).toContain('Your turn');
  await click('restart');
  await click('hint');
  expect(view.container.textContent).toContain('Block the threat in column 4');
  await click('exit');
  expect(exits).toBe(1);
});
