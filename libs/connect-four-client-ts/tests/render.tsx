import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { JSX } from '@solidjs/web';
import { flush } from 'solid-js';
import {
  OnDevice,
  type SavedPreferences,
} from '../src/connect-four-device.example';

export async function settled(): Promise<void> {
  for (let tick = 0; tick < 50; tick++) await Promise.resolve();
  flush();
}

export function renderOnDevice(
  saved: SavedPreferences,
  view: () => JSX.Element
) {
  const { clock, timers } = createHarnessClock();
  return renderWithI18n(() => (
    <ClockProvider clock={clock} timers={timers}>
      <OnDevice saved={saved}>{view()}</OnDevice>
    </ClockProvider>
  ));
}
