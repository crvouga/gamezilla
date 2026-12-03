import { useIsSignedIn } from '@libs/auth-client-ts/access-facts';
import { useMyId } from '@libs/auth-client-ts/use-current-user';
import type { QuotaDenialMeta } from '@libs/permissions-shared-ts/consume-quota-mutation';
import { consumeQuotaMutation } from '@libs/permissions-shared-ts/consume-quota-mutation';
import { evaluateQuota } from '@libs/permissions-shared-ts/evaluate-quota';
import { unitsSince } from '@libs/permissions-shared-ts/ledger-time';
import type {
  AppPolicyKey,
  AppQuota,
} from '@libs/permissions-shared-ts/permission-catalog';
import {
  isQuotaAction,
  PERMISSION,
} from '@libs/permissions-shared-ts/permission-catalog';
import { useClock } from '@pkgs/clock-client-ts/solid';
import type { Decision } from '@pkgs/permissions-shared-ts/decision';
import {
  decide,
  decideQuota,
  quotaWindowOf,
  resolveUnlockRef,
  treatmentOf,
} from '@pkgs/permissions-shared-ts/decision';
import type {
  UiTreatment,
  UnlockEntry,
} from '@pkgs/permissions-shared-ts/policy';
import { policyVersionOf } from '@pkgs/permissions-shared-ts/policy';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import { useCreateId } from '@pkgs/uuid-client-ts/solid';
import type { Accessor } from 'solid-js';
import { usePermissionInputs } from './use-permission-subject';
import { usePrivacyDecision } from './use-privacy-decision';

export type Permissions = {
  readonly isLoading: Accessor<boolean>;
  readonly can: (action: AppPolicyKey) => Decision;
  readonly remaining: (quota: AppQuota) => number | null;
  readonly consume: (
    quota: AppQuota,
    idempotencyKey: string,
    amount?: number
  ) => Promise<Decision>;
  readonly gate: (
    action: AppPolicyKey,
    onDenied: (decision: Decision) => void
  ) => boolean;
  readonly treatment: (action: AppPolicyKey) => UiTreatment;
  readonly unlock: (decision: Decision) => UnlockEntry | undefined;
};

type LedgerRow = {
  readonly quota: string;
  readonly amount: number;
  readonly consumed_at: string;
};

function isDenialMeta(meta: unknown): meta is QuotaDenialMeta {
  if (typeof meta !== 'object' || meta === null) return false;
  const decision = (meta as { decision?: unknown }).decision;
  return typeof decision === 'object' && decision !== null;
}

function useQuotaLedger(myId: Accessor<string>): {
  readonly usedIn: (quota: string, startMs: number) => number;
  readonly isLoading: Accessor<boolean>;
} {
  const { rows, isLoading } = createQuery(
    () => sql<LedgerRow>`
    SELECT quota, amount, consumed_at
    FROM permissions_quota_ledger
    WHERE owner_id = ${myId()} AND deleted_at IS NULL
  `
  );
  const usedIn = (quota: string, startMs: number): number =>
    unitsSince(
      rows().filter((row) => row.quota === quota),
      startMs
    );
  return { usedIn, isLoading };
}

export function usePermissions(): Permissions {
  const { policy, subject, isLoading: inputsLoading } = usePermissionInputs();
  const privacyDecision = usePrivacyDecision();
  const clock = useClock();
  const myId = useMyId();
  const signedIn = useIsSignedIn();
  const createId = useCreateId();
  const mutationClient = useMutationClient();
  const ledger = useQuotaLedger(myId);
  const isLoading = (): boolean => inputsLoading() || ledger.isLoading();

  const quotaDecision = (quota: AppQuota, amount: number): Decision => {
    const nowMs = clock.now();
    const window = quotaWindowOf(policy(), subject(), quota, { nowMs });
    const used =
      window === undefined ? 0 : ledger.usedIn(quota, window.startMs);
    return decideQuota(policy(), subject(), quota, { used, nowMs, amount });
  };

  const can = (action: AppPolicyKey): Decision => {
    if (isQuotaAction(action)) return quotaDecision(action, 1);
    const decision = decide(policy(), subject(), action);
    return action === PERMISSION.profileDeleteAccount ||
      action === PERMISSION.profileExportData
      ? privacyDecision(action, decision)
      : decision;
  };

  const consume = async (
    quota: AppQuota,
    idempotencyKey: string,
    amount = 1
  ): Promise<Decision> => {
    const result = await mutationClient.mutate(consumeQuotaMutation, {
      id: createId(),
      quota,
      idempotencyKey,
      amount,
    });
    if (!result.ok) {
      const meta = result.failures[0]?.meta;
      if (isDenialMeta(meta)) return meta.decision;
      return {
        allowed: false,
        reason: 'not_granted',
        policyVersion: policyVersionOf(policy()),
      };
    }
    const nowMs = clock.now();
    return evaluateQuota(
      { query: mutationClient.query },
      {
        identity: {
          actorId: myId(),
          accountId: signedIn() ? myId() : null,
          isAnon: !signedIn(),
        },
        quota,
        nowMs,
        clientAtMs: nowMs,
        amount: 0,
      }
    );
  };

  return {
    isLoading,
    can,
    remaining: (quota) =>
      isLoading() ? null : (quotaDecision(quota, 0).remaining ?? null),
    consume,
    gate: (action, onDenied) => {
      const decision = can(action);
      if (!decision.allowed) onDenied(decision);
      return decision.allowed;
    },
    treatment: (action) =>
      treatmentOf(policy(), action, isQuotaAction(action) ? 'quota' : 'grant'),
    unlock: (decision) =>
      decision.unlockRef === undefined
        ? undefined
        : resolveUnlockRef(policy(), decision.unlockRef),
  };
}
