import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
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
  return renderWithI18n(() => <OnDevice saved={saved}>{view()}</OnDevice>);
}
