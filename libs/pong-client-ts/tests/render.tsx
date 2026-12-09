import {
  GamePreferencesDevice,
  type SavedPreference,
} from '@libs/game-menu-client-ts/game-preferences-device';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import type { JSX } from '@solidjs/web';

export function renderOnDevice(
  ui: () => JSX.Element,
  saved?: readonly SavedPreference[]
) {
  return renderWithI18n(() => (
    <GamePreferencesDevice saved={saved}>{ui()}</GamePreferencesDevice>
  ));
}
