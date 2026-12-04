import {
  QUORIDOR_HILL_PLAYABLE,
  QUORIDOR_PLAYABLE,
} from '@libs/quoridor-harness-ts/quoridor-playable';
import { stepsFor } from '@pkgs/gherkin-shared-ts/registry';
import { observeGameJourney, playGameJourney } from './game-journey';
import {
  observeGameSessionPartyJourney,
  type PublicGameSession,
  playGameSessionPartyJourney,
} from './game-session-party-journey';
import type { JourneyWorld } from './journey-types';

type QuoridorRemembered =
  | { readonly kind: 'first'; readonly completed: boolean }
  | { readonly kind: 'hill'; readonly finished: PublicGameSession };

const { When, Then } = stepsFor<
  JourneyWorld & { readonly memo: Map<string, QuoridorRemembered> }
>();

When('Alice and Bob play Classic Quoridor from fresh devices', async (w) => {
  w.memo.set('quoridor-first', {
    kind: 'first',
    completed: await playGameJourney(w.journey, QUORIDOR_PLAYABLE),
  });
});
Then(
  'Alice and Bob see the same completed Classic Quoridor game',
  async (w) => {
    const entry = w.memo.get('quoridor-first');
    if (entry?.kind !== 'first')
      throw new Error('Classic Quoridor did not start');
    await observeGameJourney(w.journey, QUORIDOR_PLAYABLE, entry.completed);
  }
);
When(
  'Alice plays Four-Player King of the Hill against bots while Bob watches',
  async (w) => {
    w.memo.set('quoridor-hill-finished', {
      kind: 'hill',
      finished: await playGameSessionPartyJourney(
        w.journey,
        QUORIDOR_HILL_PLAYABLE
      ),
    });
  }
);
Then(
  'Alice and Bob see the same completed Four-Player King of the Hill game',
  async (w) => {
    const entry = w.memo.get('quoridor-hill-finished');
    if (entry?.kind !== 'hill')
      throw new Error('King of the Hill did not finish');
    await observeGameSessionPartyJourney(w.journey, entry.finished);
  }
);
