import { useGameSessionCan } from '@libs/game-session-client-ts/use-game-session-can';
import { resourceRolesApplicationLayer } from '@libs/permissions-harness-ts/application';
import { clientGatingLayer } from '@libs/permissions-harness-ts/client';
import { grantKeyOf } from '@libs/permissions-shared-ts/capabilities';
import type { CaseInput } from '@libs/permissions-shared-ts/people';
import {
  capabilityOf,
  identityFor,
  personOf,
  spacePresenceOf,
} from '@libs/permissions-shared-ts/people';
import { serverEnforcementLayer } from '@libs/permissions-shared-ts/server';
import {
  SPACE_ID,
  SPACE_TABLES,
  seedPlaceInSpaceOnDevice,
} from '@libs/spaces-harness-ts/space-decision-world';
import { bindDecisions } from '@pkgs/dmn-shared-ts/registry';
import { gamesHeldTo } from '../conformance-world';
import {
  performGameSessionDecision,
  seedGameSessionDecision,
} from './game-session-decision-operations';

const GAMES = gamesHeldTo('specs/games/game-session-access.dmn');

function creatorOf(input: CaseInput, actorId: string): string {
  return spacePresenceOf(input) === 'host' ? actorId : 'someone-else';
}

function memberOf(input: CaseInput): string {
  const identity = identityFor(personOf(input));
  return identity.accountId ?? identity.actorId;
}

bindDecisions({
  spec: 'game-session-access',
  layers: {
    'application decision': resourceRolesApplicationLayer((input, actorId) => ({
      spacePresence: spacePresenceOf(input),
      gameSessionCreatorId: creatorOf(input, actorId),
    })),
    'server enforcement': serverEnforcementLayer({
      tables: SPACE_TABLES,
      seed: seedGameSessionDecision,
      operationFor: () => performGameSessionDecision(GAMES),
    }),
    'client gating': clientGatingLayer({
      tables: SPACE_TABLES,
      seed: seedPlaceInSpaceOnDevice,
      probe: (input) => {
        const can = useGameSessionCan(
          () => SPACE_ID,
          () => ({ creator: creatorOf(input, memberOf(input)) }),
          grantKeyOf(capabilityOf(input))
        );
        return () => ({ answer: can() ? 'yes' : 'no' });
      },
    }),
  },
});
