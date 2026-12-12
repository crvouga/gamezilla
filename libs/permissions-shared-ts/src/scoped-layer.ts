import type { DecisionLayer } from '@pkgs/dmn-shared-ts/registry';
import { policyAt } from '@pkgs/permissions-shared-ts/policy';
import type { AccessScope, ProfileSection } from './access-scope';
import { grantKeyOf } from './capabilities';
import { decideGrant } from './decide-for-actor';
import type { CaseInput } from './people';
import {
  CASE_NOW_MS,
  capabilityOf,
  factsOf,
  identityFor,
  personOf,
} from './people';
import type { AppGrantKey } from './permission-catalog';
import { PERMISSION } from './permission-catalog';
import { DEFAULT_PERMISSION_POLICY } from './permission-policy';
import { answerOnly } from './reasons';

export function scopedApplicationLayer(
  scopeOf: (input: CaseInput) => AccessScope
): DecisionLayer {
  return {
    observes: ['answer'],
    decide: (input) =>
      answerOnly(
        decideGrant({
          actorId: identityFor(personOf(input)).actorId,
          policy: policyAt(DEFAULT_PERMISSION_POLICY, CASE_NOW_MS),
          facts: factsOf(input, CASE_NOW_MS),
          key: grantKeyOf(capabilityOf(input)),
          scope: scopeOf(input),
        })
      ),
  };
}

const SECTION_OF: ReadonlyMap<AppGrantKey, ProfileSection> = new Map([
  [PERMISSION.profileView, 'profile'],
  [PERMISSION.profileViewActivity, 'activity'],
  [PERMISSION.profileViewFriends, 'friends'],
  [PERMISSION.profileViewMatches, 'matches'],
  [PERMISSION.profileViewStats, 'stats'],
  [PERMISSION.profileViewPresence, 'presence'],
]);

export function profileSectionOf(input: CaseInput): ProfileSection {
  return SECTION_OF.get(grantKeyOf(capabilityOf(input))) ?? 'profile';
}
