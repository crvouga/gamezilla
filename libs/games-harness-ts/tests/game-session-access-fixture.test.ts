import { expect, test } from 'bun:test';
import { serverEnforcementLayer } from '@libs/permissions-shared-ts/server';
import { SPACE_TABLES } from '@libs/spaces-harness-ts/space-decision-world';
import { gamesHeldTo } from './conformance-world';
import {
  performGameSessionDecision,
  performParticipantCallOff,
  seedGameSessionDecision,
} from './dmn/game-session-decision-operations';

const layer = serverEnforcementLayer({
  tables: SPACE_TABLES,
  seed: seedGameSessionDecision,
  operationFor: () =>
    performGameSessionDecision(
      gamesHeldTo('specs/games/game-session-access.dmn')
    ),
});

// regression: game-session-access-fixture-readiness
test.each([
  ['host', 'configure a game session'],
  ['host', 'configure a game session bot'],
  ['host', 'start a game session'],
  ['host', 'play a game session'],
  ['joined', 'play a game session'],
] as const)(
  'a guest who is %s can %s for every registered game',
  async (place, capability) => {
    const answer = await layer.decide(
      {
        'who is asking': 'guest',
        'their place in the space': place,
        'what they want to do': capability,
      },
      {
        decisionId: 'game-session-access',
        caseId: `${place}-${capability}`,
        world: undefined,
      }
    );
    expect(answer).toEqual({ answer: 'yes' });
  }
);

test('a joined guest playing a two-person game may call it off before each side has moved, in every registered game', async () => {
  const answer = await serverEnforcementLayer({
    tables: SPACE_TABLES,
    seed: seedGameSessionDecision,
    operationFor: () =>
      performParticipantCallOff(
        gamesHeldTo('specs/games/game-session-access.dmn')
      ),
  }).decide(
    {
      'who is asking': 'guest',
      'their place in the space': 'joined',
      'what they want to do': 'cancel a game session',
    },
    {
      decisionId: 'game-session-access',
      caseId: 'joined-call-off',
      world: undefined,
    }
  );
  expect(answer).toEqual({ answer: 'yes' });
});
