import { expect, test } from 'bun:test';
import { openContentSection } from '@libs/game-puzzle-harness-ts/content-journey-device';
import { openContentLibrary } from '@libs/runtime-harness-ts/content-library-navigation';
import { requirePresent } from '@libs/runtime-harness-ts/present-value';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import type {
  Driver,
  DriverNode,
} from '@pkgs/ui-testing-root-shared-ts/driver';

const SCREENS: Record<string, readonly string[]> = {
  choices: [Handles.gameChoices, Handles.gameChoice('puzzle-library')],
  history: ['content-library', 'content-library-history', Handles.navBack],
  play: ['content-library', 'content-play-packs', Handles.navBack],
};

function restoringSection(destination: string) {
  let screen = 'choices';
  let restored = false;
  const taps: string[] = [];
  const unused = (): never => {
    throw new Error('Unexpected driver operation');
  };
  const shown = (id: string): boolean =>
    requirePresent(SCREENS[screen], `the ${screen} screen`).includes(id);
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
          restored = true;
          screen = destination;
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

test('a choice replaced by another restored section still opens the section asked for (regression: content-library-restored-another-section)', async () => {
  const fixture = restoringSection('history');
  await openContentLibrary(fixture.ui, 'numberlink', 'play');
  expect(fixture.taps).toEqual([
    Handles.gameChoice('puzzle-library'),
    Handles.navBack,
    Handles.gameChoice('puzzle-library'),
  ]);
  expect(await fixture.ui.get('content-play-packs').isVisible()).toBe(true);
});

test('a choice disappearing into the requested section still opens the library', async () => {
  const fixture = restoringSection('play');
  await openContentSection({ ui: fixture.ui, timeoutMs: 100 }, 'play');
  expect(fixture.taps).toEqual([Handles.gameChoice('puzzle-library')]);
  expect(await fixture.ui.get('content-play-packs').isVisible()).toBe(true);
});
