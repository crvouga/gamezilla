import { expect, test } from 'bun:test';
import { openContentLibrary } from '@libs/runtime-harness-ts/content-library-navigation';
import { JOURNEY_WAIT_MS } from '@libs/runtime-harness-ts/journey-gestures';
import type {
  Driver,
  DriverNode,
} from '@pkgs/ui-testing-root-shared-ts/driver';

function restoringLibrary(destinationAppears: boolean, initial = 'choice') {
  let screen = initial;
  let from = initial;
  const taps: string[] = [];
  const destinationWaits: number[] = [];
  const original = new Error(
    'Bun.WebView: trusted click missed the selected control; hit DIV; the element is gone'
  );
  const unused = (): never => {
    throw new Error('Unexpected driver operation');
  };
  const shown = (id: string): boolean =>
    (screen === 'games' && id === 'game-menu-numberlink') ||
    (screen === 'choice' &&
      ['game-choices', 'game-choice-puzzle-build'].includes(id)) ||
    (screen === 'library' &&
      ['content-library', 'content-library-mine'].includes(id));
  // Where an interrupted tap was headed: the game's choices, then Build.
  const after = (place: string) => (place === 'games' ? 'choice' : 'library');
  const visible: DriverNode['expect']['visible'] = async (options) => {
    destinationWaits.push(options?.timeoutMs ?? 0);
    if (screen === 'loading' && destinationAppears) screen = after(from);
    if (screen === 'loading') throw new Error('Destination never appeared');
  };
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
        if (screen === 'loading') await visible(options);
        if (shown(id) || options?.visibleOr?.some(shown)) return;
        throw new Error('No navigation destination');
      },
      tap: async () => {
        taps.push(id);
        // Only the first gesture is interrupted by hydration.
        if (taps.length > 1) {
          screen = after(screen);
          return;
        }
        from = screen;
        screen = 'loading';
        throw original;
      },
      expect: { visible, hidden: unused, text: unused },
    }),
  };
  return { ui, taps, original, destinationWaits };
}

// regression: content-library-interrupted-selection-before-destination-paint
test('a removed library choice waits for its delayed destination without clicking again', async () => {
  const fixture = restoringLibrary(true);
  await openContentLibrary(fixture.ui, 'numberlink', 'build');
  expect(fixture.taps).toEqual(['game-choice-puzzle-build']);
  expect(fixture.destinationWaits).toContain(JOURNEY_WAIT_MS);
  expect(await fixture.ui.get('content-library-mine').isVisible()).toBe(true);
});

test('an interrupted library selection preserves its original error when the destination never appears', async () => {
  const fixture = restoringLibrary(false);
  await expect(
    openContentLibrary(fixture.ui, 'numberlink', 'build')
  ).rejects.toBe(fixture.original);
  expect(fixture.taps).toEqual(['game-choice-puzzle-build']);
  expect(fixture.destinationWaits).toEqual([JOURNEY_WAIT_MS]);
});

// regression: content-library-game-menu-removed-during-restoration
test('a removed game menu waits for the restored choices without tapping it again', async () => {
  const fixture = restoringLibrary(true, 'games');
  await openContentLibrary(fixture.ui, 'numberlink', 'build');
  expect(fixture.taps).toEqual([
    'game-menu-numberlink',
    'game-choice-puzzle-build',
  ]);
  expect(fixture.destinationWaits).toContain(JOURNEY_WAIT_MS);
  expect(await fixture.ui.get('content-library-mine').isVisible()).toBe(true);
});

test('a removed game menu retains its tap error if the library never appears', async () => {
  const fixture = restoringLibrary(false, 'games');
  await expect(
    openContentLibrary(fixture.ui, 'numberlink', 'build')
  ).rejects.toBe(fixture.original);
  expect(fixture.taps).toEqual(['game-menu-numberlink']);
  expect(fixture.destinationWaits).toEqual([JOURNEY_WAIT_MS]);
});
