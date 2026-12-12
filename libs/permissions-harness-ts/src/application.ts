import type { AccessScope } from '@libs/permissions-shared-ts/access-scope';
import { grantKeyOf } from '@libs/permissions-shared-ts/capabilities';
import { decideGrant } from '@libs/permissions-shared-ts/decide-for-actor';
import { unitsSince } from '@libs/permissions-shared-ts/ledger-time';
import { decideMatchedGameAllowance } from '@libs/permissions-shared-ts/matched-game-allowance';
import type { CaseInput } from '@libs/permissions-shared-ts/people';
import {
  CASE_NOW_MS,
  capabilityOf,
  countInput,
  DMN_INPUT,
  factsOf,
  identityFor,
  personOf,
  spacePresenceOf,
} from '@libs/permissions-shared-ts/people';
import type {
  AppLimit,
  AppPolicyKey,
} from '@libs/permissions-shared-ts/permission-catalog';
import { ACTION, LIMIT } from '@libs/permissions-shared-ts/permission-catalog';
import { DEFAULT_PERMISSION_POLICY } from '@libs/permissions-shared-ts/permission-policy';
import { startedEntries } from '@libs/permissions-shared-ts/puzzle-ledger';
import {
  ACCESS_REASONS,
  answerOnly,
  DAILY_MATCHED_GAME_LIMIT_REASONS,
  DAILY_PUZZLE_LIMIT_REASONS,
  HOSTING_LIMIT_REASONS,
  tableAnswer,
} from '@libs/permissions-shared-ts/reasons';
import { resolveResourceRoles } from '@libs/permissions-shared-ts/resource-roles';
import { resolveSpaceRoles } from '@libs/permissions-shared-ts/space-roles';
import type { AppPolicy } from '@libs/permissions-shared-ts/world';
import type { DecisionLayer } from '@pkgs/dmn-shared-ts/registry';
import {
  decide,
  decideLimit,
  decideQuota,
  quotaWindowOf,
} from '@pkgs/permissions-shared-ts/decision';
import type { PolicyVersion } from '@pkgs/permissions-shared-ts/policy';
import { policyAt } from '@pkgs/permissions-shared-ts/policy';
import { resolveSubject } from '@pkgs/permissions-shared-ts/resolve';
import type { Subject } from '@pkgs/permissions-shared-ts/subject';
import { startedMatchedGameTimes } from './started-matched-games';

type Active = PolicyVersion<AppPolicyKey, AppLimit>;

function activePolicy(policy: AppPolicy): Active {
  return policyAt(policy, CASE_NOW_MS);
}

function subjectOf(
  active: Active,
  input: CaseInput,
  extraRoles: readonly string[] = []
): Subject {
  return resolveSubject(active, factsOf(input, CASE_NOW_MS), extraRoles);
}

export function accessApplicationLayer(
  policy: AppPolicy = DEFAULT_PERMISSION_POLICY
): DecisionLayer {
  return {
    observes: ['answer', 'reason'],
    decide: (input) => {
      const active = activePolicy(policy);
      const key = grantKeyOf(capabilityOf(input));
      return tableAnswer(
        decide(active, subjectOf(active, input), key),
        ACCESS_REASONS
      );
    },
  };
}

export function spaceRolesApplicationLayer(
  policy: AppPolicy = DEFAULT_PERMISSION_POLICY
): DecisionLayer {
  return {
    observes: ['answer'],
    decide: (input) => {
      const active = activePolicy(policy);
      const roles = resolveSpaceRoles(spacePresenceOf(input));
      const key = grantKeyOf(capabilityOf(input));
      return answerOnly(decide(active, subjectOf(active, input, roles), key));
    },
  };
}

export function resourceRolesApplicationLayer(
  scopeOf: (input: CaseInput, actorId: string) => AccessScope,
  policy: AppPolicy = DEFAULT_PERMISSION_POLICY
): DecisionLayer {
  return {
    observes: ['answer'],
    decide: (input) => {
      const active = activePolicy(policy);
      const actorId = 'decision-actor';
      const roles = resolveResourceRoles(actorId, scopeOf(input, actorId));
      const key = grantKeyOf(capabilityOf(input));
      return answerOnly(decide(active, subjectOf(active, input, roles), key));
    },
  };
}

export function hostingLimitApplicationLayer(
  policy: AppPolicy = DEFAULT_PERMISSION_POLICY
): DecisionLayer {
  return {
    observes: ['answer', 'reason'],
    decide: (input) => {
      const active = activePolicy(policy);
      const held = countInput(input, DMN_INPUT.open);
      return tableAnswer(
        decideLimit(active, subjectOf(active, input), LIMIT.hostedSpaces, held),
        HOSTING_LIMIT_REASONS
      );
    },
  };
}

export function dailyPuzzleLimitApplicationLayer(
  policy: AppPolicy = DEFAULT_PERMISSION_POLICY
): DecisionLayer {
  return {
    observes: ['answer', 'reason'],
    decide: (input) => {
      const active = activePolicy(policy);
      const subject = subjectOf(active, input);
      const quota = ACTION.puzzleRatedSolve;
      const window = quotaWindowOf(active, subject, quota, {
        nowMs: CASE_NOW_MS,
      });
      const used =
        window === undefined
          ? 0
          : unitsSince(startedEntries(input, CASE_NOW_MS), window.startMs);
      return tableAnswer(
        decideQuota(active, subject, quota, { used, nowMs: CASE_NOW_MS }),
        DAILY_PUZZLE_LIMIT_REASONS
      );
    },
  };
}

export function dailyMatchedGameLimitApplicationLayer(
  policy: AppPolicy = DEFAULT_PERMISSION_POLICY
): DecisionLayer {
  return {
    observes: ['answer', 'reason'],
    decide: (input) => {
      const active = activePolicy(policy);
      return tableAnswer(
        decideMatchedGameAllowance(active, subjectOf(active, input), {
          startedAt: startedMatchedGameTimes(input, CASE_NOW_MS),
          nowMs: CASE_NOW_MS,
        }),
        DAILY_MATCHED_GAME_LIMIT_REASONS
      );
    },
  };
}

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
