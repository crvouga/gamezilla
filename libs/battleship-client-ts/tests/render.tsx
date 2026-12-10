import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import type { JSX } from '@solidjs/web';

export function renderBoard(ui: () => JSX.Element, width = 390) {
  const { clock, timers } = createHarnessClock();
  const view = renderWithI18n(() => (
    <ClockProvider clock={clock} timers={timers}>
      <ThemeProvider fixedLayout={{ width, height: 844 }}>{ui()}</ThemeProvider>
    </ClockProvider>
  ));
  return Object.assign(view, { clock });
}
export function byTestId(testId: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(
    `[data-testid="${testId}"]`
  );
  if (element === null) throw new Error(`No element ${testId}`);
  return element;
}
