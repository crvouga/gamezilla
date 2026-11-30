import { expect, test } from 'bun:test';
import { openContentLibrary } from '@libs/runtime-harness-ts/content-library-navigation';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import type {
  Driver,
  DriverNode,
} from '@pkgs/ui-testing-root-shared-ts/driver';

/** What each screen shows; History is the section another device left open. */
const SCREENS: Record<string, readonly string[]> = {
  choices: [Handles.gameChoices, Handles.gameChoice('puzzle-library')],
  history: ['content-library', 'content-library-history', Handles.navBack],
  play: ['content-library', 'content-play-packs', Handles.navBack],
};

function restoringHistory() {
  let screen = 'choices';
  let restored = false;
  const taps: string[] = [];
  const unused = (): never => {
    throw new Error('Unexpected driver operation');
  };
  const shown = (id: string): boolean => SCREENS[screen]!.includes(id);
  const ui: Driver = {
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
      text: unused,
      isVisible: async () => shown(id),
      wait: async (_state, options) => {
        if (shown(id) || options?.visibleOr?.some(shown)) return;
        throw new Error(`${id} is not on ${screen}`);
      },
      tap: async () => {
        taps.push(id);
        if (!restored) {
          // Hydration restores History while the Play choice is being tapped.
          restored = true;
          screen = 'history';
          throw new Error('the element is gone');
        }
        if (!shown(id)) throw new Error(`${id} is not on ${screen}`);
        screen = id === Handles.navBack ? 'choices' : 'play';
      },
      expect: {
        visible: async () => {
          if (!shown(id)) throw new Error(`${id} is not on ${screen}`);
        },
        hidden: unused,
        text: unused,
      },
    }),
  };
  return { ui, taps };
}

// regression: content-library-restored-another-section
test('a choice replaced by another restored section still opens the section asked for', async () => {
  const fixture = restoringHistory();
  await openContentLibrary(fixture.ui, 'numberlink', 'play');
  expect(fixture.taps).toEqual([
    Handles.gameChoice('puzzle-library'),
    Handles.navBack,
    Handles.gameChoice('puzzle-library'),
  ]);
  expect(await fixture.ui.get('content-play-packs').isVisible()).toBe(true);
});
