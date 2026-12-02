import { expect, test } from 'bun:test';
import { openNumberlinkSpace } from '@libs/runtime-harness-ts/numberlink-journey-navigation';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import type {
  Driver,
  DriverNode,
} from '@pkgs/ui-testing-root-shared-ts/driver';

type NavigationState = { screen: string };

function navigationDriver(state: NavigationState): Driver {
  const unused = (): never => {
    throw new Error('Unexpected driver operation');
  };
  const shown = (id: string): boolean =>
    (['games', 'restoring-game'].includes(state.screen) &&
      id === Handles.gameMenu('numberlink')) ||
    (['numberlink', 'restoring-choice', 'missing-choice'].includes(
      state.screen
    ) &&
      [Handles.gameChoices, Handles.gameChoice('puzzle-build')].includes(id)) ||
    (state.screen === 'library' &&
      ['content-library', 'content-library-mine'].includes(id));
  const visible = (id: string): void => {
    if (!shown(id)) throw new Error(`${id} is unavailable on ${state.screen}`);
  };
  return {
    kind: 'script',
    launch: unused,
    close: unused,
    key: unused,
    snapshotHtml: unused,
    get: (id): DriverNode => ({
      get: unused,
      attribute: unused,
      tapAt: unused,
      drag: unused,
      layout: unused,
      selectFile: unused,
      input: unused,
      clear: unused,
      key: unused,
      scroll: unused,
      wait: async (waitState, options) => {
        if (state.screen === 'loading-library') state.screen = 'library';
        if (waitState === 'visible' && options?.visibleOr?.some(shown)) return;
        visible(id);
      },
      isVisible: async () => shown(id),
      text: unused,
      tap: async () => {
        if (state.screen === 'restoring-choice') {
          state.screen = 'library';
          throw new Error('the element is gone');
        }
        if (state.screen === 'missing-choice')
          throw new Error('the element is gone');
        visible(id);
        state.screen = state.screen === 'games' ? 'numberlink' : 'library';
      },
      expect: {
        visible: async () => visible(id),
        hidden: unused,
        text: unused,
      },
    }),
  };
}

// regression: numberlink-journey-saved-space-opens-game-menu
// regression: numberlink-journey-checks-before-library-hydration
// regression: content-library-restored-during-game-selection
test.each([
  'games',
  'numberlink',
  'library',
  'loading-library',
  'restoring-game',
  'restoring-choice',
  'missing-choice',
])(
  'a reopened space landing on %s verifies the Numberlink destination',
  async (landing) => {
    const state: NavigationState = { screen: 'previous-attempt' };
    const ui = navigationDriver(state);
    const opening = openNumberlinkSpace(
      {
        openLink: async (link) => {
          expect(link).toBe('/space/saved-numberlink-space');
          state.screen = landing;
        },
        act: async (_name, gestures) => gestures(ui),
      },
      '/space/saved-numberlink-space',
      'build'
    );
    if (landing === 'missing-choice') {
      await expect(opening).rejects.toThrow('the element is gone');
    } else {
      await opening;
      expect(await ui.get('content-library-mine').isVisible()).toBe(true);
    }
  }
);
