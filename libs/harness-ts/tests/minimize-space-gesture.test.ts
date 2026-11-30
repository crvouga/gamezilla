import { expect, test } from 'bun:test';
import { reachAccountMenu } from '@libs/harness-ts/driver-gestures';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import type {
  Driver,
  DriverNode,
} from '@pkgs/ui-testing-root-shared-ts/driver';

// regression: minimize-pressed-again-mid-transition
test('presses Minimize once while the space shrinks into its pill', async () => {
  // Minimizing runs as a view transition: the space bar stays on screen
  // until the browser has its "before" picture, then the app bar replaces it.
  let pressed = false;
  let minimized = false;
  let minimizeTaps = 0;
  const unused = (): never => {
    throw new Error('Unexpected gesture');
  };
  const visible = (id: string): boolean =>
    (id === Handles.spaceClose && !minimized) ||
    (id === Handles.statusCurrentUser && minimized);
  const ui: Driver = {
    kind: 'script',
    launch: unused,
    close: unused,
    key: unused,
    snapshotHtml: unused,
    get: (id): DriverNode => ({
      get: unused,
      attribute: async () => null,
      tapAt: unused,
      drag: unused,
      layout: unused,
      selectFile: unused,
      input: unused,
      clear: unused,
      key: unused,
      scroll: unused,
      wait: unused,
      isVisible: async () => visible(id),
      text: unused,
      tap: async () => {
        if (id !== Handles.spaceClose) throw new Error(`tap ${id}`);
        minimizeTaps += 1;
        if (pressed) {
          // The transition swaps the bar out under the second press.
          minimized = true;
          throw new Error(
            'timeout waiting for \'[data-testid="space-close"]\' to be actionable; the element is gone'
          );
        }
        pressed = true;
      },
      expect: {
        visible: async () => {
          if (!visible(id)) throw new Error(`${id} hidden`);
        },
        hidden: async () => {
          if (id === Handles.spaceClose && pressed) minimized = true;
          if (visible(id)) throw new Error(`${id} still shown`);
        },
        text: unused,
      },
    }),
  };
  const account = await reachAccountMenu(ui, 20_000);
  expect(await account.isVisible()).toBe(true);
  expect(minimizeTaps).toBe(1);
});
