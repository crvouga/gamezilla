import { expect, test } from 'bun:test';
import { openContentLibrary } from '@libs/runtime-harness-ts/content-library-navigation';
import { requirePresent } from '@libs/runtime-harness-ts/present-value';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import type {
  Driver,
  DriverNode,
} from '@pkgs/ui-testing-root-shared-ts/driver';

const RESULT_CLOSE = 'game-result-close';
const SAVED: readonly [string, string] = [
  'content-position-save-status',
  'Progress saved on this device.',
];

const SCREENS: Record<string, readonly string[]> = {
  solved: ['content-attempt', SAVED[0], RESULT_CLOSE, Handles.navBack],
  attempt: ['content-attempt', SAVED[0], Handles.navBack],
  choices: [Handles.gameChoices, Handles.gameChoice('puzzle-history')],
  history: ['content-library', 'content-library-history', Handles.navBack],
};

const AFTER_TAP: Record<string, string> = {
  [RESULT_CLOSE]: 'attempt',
  [Handles.navBack]: 'choices',
  [Handles.gameChoice('puzzle-history')]: 'history',
};

function restoredSolvedAttempt() {
  let screen = 'solved';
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
        if (!shown(id)) throw new Error(`${id} is not on ${screen}`);
        if (screen === 'solved' && id !== RESULT_CLOSE)
          throw new Error('solid-dom: element is occluded by a modal scrim');
        screen = requirePresent(AFTER_TAP[id], `where ${id} leads`);
      },
      expect: {
        visible: async () => {
          if (!shown(id)) throw new Error(`${id} is not on ${screen}`);
        },
        hidden: async () => {
          if (shown(id)) throw new Error(`${id} is still on ${screen}`);
        },
        text: async (text) => {
          if (id !== SAVED[0] || text !== SAVED[1])
            throw new Error(`${id} does not read ${String(text)}`);
        },
      },
    }),
  };
  return { ui, taps };
}

// regression: content-library-restored-solved-attempt-result-dialog
test('a reopened space restored on a solved attempt closes the result before going back to the library', async () => {
  const fixture = restoredSolvedAttempt();
  await openContentLibrary(fixture.ui, 'numberlink', 'history');
  expect(fixture.taps).toEqual([
    RESULT_CLOSE,
    Handles.navBack,
    Handles.gameChoice('puzzle-history'),
  ]);
  expect(await fixture.ui.get('content-library-history').isVisible()).toBe(
    true
  );
});
