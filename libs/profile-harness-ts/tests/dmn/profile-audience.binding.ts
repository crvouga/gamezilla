import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import { userProfileViewRunner } from '@libs/friends-server-ts/social-profile-runners';
import { FRIENDS_TABLES } from '@libs/friends-shared-ts/tables';
import { grantKeyOf } from '@libs/permissions-shared-ts/capabilities';
import type { CaseInput } from '@libs/permissions-shared-ts/people';
import { capabilityOf } from '@libs/permissions-shared-ts/people';
import {
  type AppGrantKey,
  PERMISSION,
} from '@libs/permissions-shared-ts/permission-catalog';
import {
  personCaseScope,
  personTargetOf,
  seedPerson,
} from '@libs/permissions-shared-ts/person-world';
import {
  profileSectionOf,
  scopedApplicationLayer,
} from '@libs/permissions-shared-ts/scoped-layer';
import type { ServerOperation } from '@libs/permissions-shared-ts/server';
import {
  OperationRefused,
  serverEnforcementLayer,
} from '@libs/permissions-shared-ts/server';
import type { UserProfileViewResult } from '@libs/profile-shared-ts/social-result-queries';
import { PROFILE_TABLES } from '@libs/profile-shared-ts/tables';
import { bindDecisions } from '@pkgs/dmn-shared-ts/registry';
import sql from '@pkgs/sql-root-shared-ts/sql';

type Flag = keyof Pick<
  UserProfileViewResult,
  | 'canViewProfile'
  | 'canViewActivity'
  | 'canViewFriends'
  | 'canViewMatches'
  | 'canViewStats'
  | 'canViewPresence'
>;

const FLAG_OF: ReadonlyMap<AppGrantKey, Flag> = new Map([
  [PERMISSION.profileView, 'canViewProfile'],
  [PERMISSION.profileViewActivity, 'canViewActivity'],
  [PERMISSION.profileViewFriends, 'canViewFriends'],
  [PERMISSION.profileViewMatches, 'canViewMatches'],
  [PERMISSION.profileViewStats, 'canViewStats'],
  [PERMISSION.profileViewPresence, 'canViewPresence'],
]);

function flagOf(input: CaseInput): Flag {
  const flag = FLAG_OF.get(grantKeyOf(capabilityOf(input)));
  if (flag === undefined) throw new Error('conformance: not a profile part');
  return flag;
}

const viewProfile: ServerOperation = async (c) => {
  const view = await userProfileViewRunner.run(
    {
      db: {
        query: (query) => c.db.query(sql<Record<string, unknown>>`${query}`),
      },
      env: c.env,
    },
    { userId: personTargetOf(c.input) }
  );
  if (!('userId' in view) || view[flagOf(c.input)] !== true) {
    throw new OperationRefused('the profile hides this part');
  }
};

bindDecisions({
  spec: 'profile-audience',
  layers: {
    'application decision': scopedApplicationLayer((input) =>
      personCaseScope(input, profileSectionOf(input))
    ),
    'server enforcement': serverEnforcementLayer({
      tables: [...PROFILE_TABLES, ...FRIENDS_TABLES, ...BILLING_TABLES],
      seed: (c) => seedPerson(c, profileSectionOf(c.input)),
      operationFor: () => viewProfile,
    }),
  },
});
