import { capabilityKey } from '@libs/permissions-shared-ts/capabilities';
import { CASE_NOW_MS, factsOf } from '@libs/permissions-shared-ts/people';
import { DEFAULT_PERMISSION_POLICY } from '@libs/permissions-shared-ts/permission-policy';
import { decidePrivacyAccess } from '@libs/permissions-shared-ts/privacy-permission';
import { bindDecisions } from '@pkgs/dmn-shared-ts/registry';
import { decide } from '@pkgs/permissions-shared-ts/decision';
import type { DenialReason } from '@pkgs/permissions-shared-ts/policy';
import { policyAt } from '@pkgs/permissions-shared-ts/policy';
import { resolveSubject } from '@pkgs/permissions-shared-ts/resolve';

const REASONS = {
  requires_account: 'needs an account',
  requires_connection: 'needs a connection',
  requires_recent_proof: 'prove the account again',
} as const;

function hasReasonText(reason: DenialReason): reason is keyof typeof REASONS {
  return Object.hasOwn(REASONS, reason);
}

bindDecisions({
  spec: 'privacy-access',
  layers: {
    'application decision': {
      decide(input) {
        const policy = policyAt(DEFAULT_PERMISSION_POLICY, CASE_NOW_MS);
        const key = capabilityKey(String(input['what they want to do']));
        const account = decide(
          policy,
          resolveSubject(policy, factsOf(input, CASE_NOW_MS), []),
          key
        );
        const answer = decidePrivacyAccess(account, {
          connected: input['has a connection'] === 'yes',
          authenticatedAtMs:
            input['account proof is less than 10 minutes old'] === 'yes'
              ? CASE_NOW_MS
              : CASE_NOW_MS - 600_000,
          nowMs: CASE_NOW_MS,
        });
        const reason = answer.reason;
        return {
          answer: answer.allowed ? 'yes' : 'no',
          reason:
            reason === undefined
              ? 'none'
              : hasReasonText(reason)
                ? REASONS[reason]
                : reason,
        };
      },
    },
  },
});
