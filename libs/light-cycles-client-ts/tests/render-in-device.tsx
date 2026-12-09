import {
  PreferenceDevice,
  type SavedPreferences,
} from '@libs/game-menu-client-ts/game-preferences-device.example';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import type { JSX } from '@solidjs/web';

export function renderInDevice(
  ui: () => JSX.Element,
  saved?: SavedPreferences
) {
  return renderWithI18n(() => (
    <PreferenceDevice saved={saved}>{ui()}</PreferenceDevice>
  ));
}
