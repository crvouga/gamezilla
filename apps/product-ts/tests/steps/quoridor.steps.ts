import {
  QUORIDOR_HILL_PLAYABLE,
  QUORIDOR_PLAYABLE,
} from '@libs/quoridor-harness-ts/quoridor-playable';
import {
  observeGameJourney,
  playGameJourney,
} from '@libs/runtime-harness-ts/game-journey';
import {
  observeGameSessionPartyJourney,
  type PublicGameSession,
  playGameSessionPartyJourney,
} from '@libs/runtime-harness-ts/game-session-party-journey';
import { Then, When } from './define';

function isPublicGameSession(value: unknown): value is PublicGameSession {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof Reflect.get(value, 'position') === 'string' &&
    typeof Reflect.get(value, 'status') === 'string' &&
    typeof Reflect.get(value, 'turn') === 'string' &&
    typeof Reflect.get(value, 'outcome') === 'string' &&
    typeof Reflect.get(value, 'ply') === 'number' &&
    typeof Reflect.get(value, 'canMove') === 'boolean'
  );
}

When('the team checks Classic Quoridor in this environment', async (w) => {
  w.memo.set(
    'quoridor-first',
    await playGameJourney(w.journey, QUORIDOR_PLAYABLE)
  );
});
Then(
  'two people can find each other and complete Classic Quoridor with the same result',
  async (w) => {
    const first = w.memo.get('quoridor-first');
    if (typeof first !== 'boolean')
      throw new Error('Classic Quoridor did not start');
    await observeGameJourney(w.journey, QUORIDOR_PLAYABLE, first);
  }
);
When(
  'the team checks Four-Player King of the Hill in this environment',
  async (w) => {
    w.memo.set(
      'quoridor-hill-finished',
      await playGameSessionPartyJourney(w.journey, QUORIDOR_HILL_PLAYABLE)
    );
  }
);
Then(
  'a person and three bots can complete Four-Player King of the Hill, and someone else in the space sees the same result',
  async (w) => {
    const finished: unknown = w.memo.get('quoridor-hill-finished');
    if (!isPublicGameSession(finished))
      throw new Error('King of the Hill did not finish');
    await observeGameSessionPartyJourney(w.journey, finished);
  }
);
