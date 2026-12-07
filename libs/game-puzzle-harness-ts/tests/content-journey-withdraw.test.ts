import { expect, test } from 'bun:test';
import { withdrawJourneyPublications } from '@libs/game-puzzle-harness-ts/content-journey-withdraw';
import { journeyScreensDriver } from './journey-screens-driver';

const PUBLISH = ['content-author', 'content-author-publish'];

test.each([true, false])(
  'withdraws after the publication read settles (success dialog stays open: %s)',
  async (showOutcome) => {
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
        published: [...PUBLISH, 'content-view-publication', 'content-withdraw'],
        confirm: ['content-withdraw-dialog', 'content-withdraw-confirm'],
        withdrawn: ['content-withdraw-dialog', 'content-withdraw-dismiss'],
        done: PUBLISH,
      },
      leads: {
        'library:content-draft-p': 'builder',
        'builder:content-open-publish': 'checking',
        'published:content-withdraw': 'confirm',
        'confirm:content-withdraw-confirm': showOutcome ? 'withdrawn' : 'done',
        'withdrawn:content-withdraw-dismiss': 'done',
      },
      enabledArrives: { 'checking:content-withdraw': 'published' },
    });
    await withdrawJourneyPublications({
      device: { ui: device.ui, timeoutMs: 20_000 },
      documentIds: ['p'],
    });
    expect(device.taps).toEqual([
      'content-draft-p',
      'content-open-publish',
      'content-withdraw',
      'content-withdraw-confirm',
      ...(showOutcome ? ['content-withdraw-dismiss'] : []),
    ]);
  }
);
