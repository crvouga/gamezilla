import { expect, test } from 'bun:test';
import { withdrawJourneyPublications } from '@libs/game-puzzle-harness-ts/content-journey-withdraw';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import {
  type JourneyScreens,
  journeyScreensDriver,
} from './journey-screens-driver';

const PUBLISH = ['content-author', 'content-author-publish'];

const expectSettledPublication: JourneyScreens['expectText'] = (
  { id },
  value,
  options
) => {
  expect(id).toBe('content-publication-status');
  for (const label of ['Published', 'Previously published'])
    expect(label.includes(value)).toBe(true);
  for (const label of ['Checking publication', 'Awaiting confirmation'])
    expect(label.includes(value)).toBe(false);
  expect(options?.exact).toBe(false);
};

function redrawDismissControl(ui: Driver): Driver {
  let redrawing = true;
  return {
    ...ui,
    get: (id) => {
      const node = ui.get(id);
      if (id !== 'content-withdraw-dismiss') return node;
      return {
        ...node,
        isVisible: async () => {
          if (!redrawing) return node.isVisible();
          redrawing = false;
          return false;
        },
      };
    },
  };
}

test.each([
  ['success', ['content-withdraw-dismiss']],
  ['reset', ['content-withdraw-confirm', 'content-withdraw-dismiss']],
  ['closed', []],
  ['redrawn', ['content-withdraw-confirm', 'content-withdraw-dismiss']],
])(
  'withdraws after the publication read settles with a %s dialog (regression: journey-withdraw-pressed-while-publication-reads)',
  async (outcome, actions) => {
    const device = journeyScreensDriver({
      start: 'library',
      screens: {
        library: [
          'content-library',
          'content-library-mine',
          'content-create-puzzle',
          'content-draft-p',
        ],
        builder: [
          'content-author',
          'content-author-stage',
          'content-open-publish',
        ],
        checking: [
          ...PUBLISH,
          'content-publication-status',
          'content-view-publication',
          'content-withdraw',
        ],
        published: [
          ...PUBLISH,
          'content-publication-status',
          'content-withdraw',
        ],
        confirm: ['content-withdraw-dialog', 'content-withdraw-confirm'],
        withdrawn:
          actions.length === 0
            ? PUBLISH
            : [...PUBLISH, 'content-withdraw-dialog', ...actions],
        closed: PUBLISH,
      },
      leads: {
        'library:content-draft-p': 'builder',
        'builder:content-open-publish': 'checking',
        'published:content-withdraw': 'confirm',
        'confirm:content-withdraw-confirm': 'withdrawn',
        'withdrawn:content-withdraw-dismiss': 'closed',
      },
      textArrives: { 'checking:content-publication-status': 'published' },
      expectText: expectSettledPublication,
    });
    await withdrawJourneyPublications({
      device: {
        ui: outcome === 'redrawn' ? redrawDismissControl(device.ui) : device.ui,
        timeoutMs: 20_000,
      },
      documentIds: ['p'],
    });
    expect(device.taps).toEqual([
      'content-draft-p',
      'content-open-publish',
      'content-withdraw',
      'content-withdraw-confirm',
      ...actions.filter((id) => id !== 'content-withdraw-confirm'),
    ]);
  }
);
