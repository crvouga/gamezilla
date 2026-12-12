import {
  personCaseScope,
  personTargetOf,
  seedPerson,
} from '@libs/permissions-shared-ts/person-world';
import { scopedApplicationLayer } from '@libs/permissions-shared-ts/scoped-layer';
import {
  replayOperation,
  serverEnforcementLayer,
} from '@libs/permissions-shared-ts/server';
import { FRIENDS_TABLES } from '@libs/friends-shared-ts/tables';
import { PROFILE_TABLES } from '@libs/profile-shared-ts/tables';
import {
  SPACE_ID,
  SPACE_TABLES,
  seedHostedSpace,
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
    'application decision': scopedApplicationLayer((input) =>
      personCaseScope(input, 'profile')
    ),
    'server enforcement': serverEnforcementLayer({
      tables: [...SPACE_TABLES, ...FRIENDS_TABLES, ...PROFILE_TABLES],
      seed: async (c) => {
        await seedHostedSpace(c);
        await seedPerson(c, 'profile');
      },
      operationFor: () => invite,
    }),
  },
});
