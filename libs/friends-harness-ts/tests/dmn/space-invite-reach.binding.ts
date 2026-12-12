import { FRIENDS_TABLES } from '@libs/friends-shared-ts/tables';
import {
  personApplicationLayer,
  personTargetOf,
  seedPerson,
} from '@libs/permissions-harness-ts/person-world';
import { DMN_INPUT } from '@libs/permissions-shared-ts/people';
import {
  replayOperation,
  serverEnforcementLayer,
} from '@libs/permissions-shared-ts/server';
import { PROFILE_TABLES } from '@libs/profile-shared-ts/tables';
import {
  SPACE_ID,
  SPACE_TABLES,
  seedPlaceInSpace,
} from '@libs/spaces-harness-ts/space-decision-world';
import { addSpaceUserMutation } from '@libs/spaces-shared-ts/add-space-user-mutation';
import { bindDecisions } from '@pkgs/dmn-shared-ts/registry';

const invite = replayOperation(addSpaceUserMutation, (c) => ({
  spaceId: SPACE_ID,
  userId: personTargetOf(c.input),
}));

bindDecisions({
  spec: 'space-invite-reach',
  layers: {
    'application decision': personApplicationLayer(() => 'profile'),
    'server enforcement': serverEnforcementLayer({
      tables: [...SPACE_TABLES, ...FRIENDS_TABLES, ...PROFILE_TABLES],
      seed: async (c) => {
        await seedPlaceInSpace({
          ...c,
          input: { ...c.input, [DMN_INPUT.place]: 'host' },
        });
        await seedPerson(c, 'profile');
      },
      operationFor: () => invite,
    }),
  },
});
