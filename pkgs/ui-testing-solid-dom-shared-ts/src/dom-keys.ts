import type { DriverKey } from '@pkgs/ui-testing-root-shared-ts/keys';
import { DRIVER_KEY_TO_DOM } from '@pkgs/ui-testing-root-shared-ts/keys';

export const DRIVER_KEY_TO_USER_EVENT: Record<DriverKey, string> = {
  enter: '{Enter}',
  backspace: '{Backspace}',
  tab: '{Tab}',
  escape: '{Escape}',
  arrowUp: '{ArrowUp}',
  arrowDown: '{ArrowDown}',
  arrowLeft: '{ArrowLeft}',
  arrowRight: '{ArrowRight}',
  home: '{Home}',
  end: '{End}',
  space: '[Space]',
  delete: '{Delete}',
  commandPalette: '{Control>}k{/Control}',
  letterW: 'w',
  letterA: 'a',
  letterS: 's',
  letterD: 'd',
};

export function userEventKeyFromDom(domKey: string): string {
  for (const [driverKey, mapped] of Object.entries(DRIVER_KEY_TO_DOM)) {
    if (mapped === domKey) {
      return DRIVER_KEY_TO_USER_EVENT[driverKey as DriverKey];
    }
  }
  return domKey.replace(/[{[]/g, '$&$&');
}

export function escapeUserEventText(text: string): string {
  return text.replace(/[{[]/g, '$&$&');
}
