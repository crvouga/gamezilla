import { present } from '@pkgs/assert-root-shared-ts/present';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { KvProvider } from '@pkgs/kv-root-client-ts/solid';
import type { Kv } from '@pkgs/kv-root-shared-ts/interface';
import {
  GAME_SIDES,
  type GameSide,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import type { JSX } from '@solidjs/web';

export function gameSideOf(side: string): GameSide {
  return present(
    GAME_SIDES.find((known) => known === side),
    `the game side ${side}`
  );
}

export function renderBoard(
  ui: () => JSX.Element,
  layout = { width: 390, height: 844 },
  kv?: Kv
) {
  const { clock, timers } = createHarnessClock();
  const themed = () => (
    <ThemeProvider fixedLayout={layout}>{ui()}</ThemeProvider>
  );
  return renderWithI18n(() => (
    <ClockProvider clock={clock} timers={timers}>
      {kv === undefined ? (
        themed()
      ) : (
        <KvProvider value={kv}>{themed()}</KvProvider>
      )}
    </ClockProvider>
  ));
}
export function byTestId(testId: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(
    `[data-testid="${testId}"]`
  );
  if (element === null) throw new Error(`No element ${testId}`);
  return element;
}
