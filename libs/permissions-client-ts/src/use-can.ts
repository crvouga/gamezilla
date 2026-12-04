import { useMyId } from '@libs/auth-client-ts/use-current-user';
import {
  adRewardQuota,
  utcDayStartMs,
} from '@libs/permissions-shared-ts/ad-reward';
import {
  decideMatchedGameAllowance,
  type MatchedGamesLeft,
  matchedGamesLeftShown,
} from '@libs/permissions-shared-ts/matched-game-allowance';
import type {
  AppGrantKey,
  AppLimit,
} from '@libs/permissions-shared-ts/permission-catalog';
import {
  ACTION,
  LIMIT,
  PERMISSION,
} from '@libs/permissions-shared-ts/permission-catalog';
import type { UnfinishedGames } from '@libs/permissions-shared-ts/unfinished-games-permission';
import { decideUnfinishedGames } from '@libs/permissions-shared-ts/unfinished-games-permission';
import { useClock } from '@pkgs/clock-client-ts/solid';
import type { Decision } from '@pkgs/permissions-shared-ts/decision';
import { decide, decideLimit } from '@pkgs/permissions-shared-ts/decision';
import { type Accessor, createMemo } from 'solid-js';
import type { AccessScopeAccessor } from './use-permission-subject';
import { usePermissionInputs } from './use-permission-subject';
import { useQuotaLedger } from './use-permissions';
import { usePrivacyDecision } from './use-privacy-decision';

export function useLimitDecision(
  key: AppLimit,
  used: Accessor<number>
): Accessor<Decision> {
  const { policy, subject } = usePermissionInputs();
  return () => decideLimit(policy(), subject(), key, used());
}

export function useUnfinishedGamesDecision(
  held: Accessor<UnfinishedGames>
): Accessor<Decision> {
  const limit = useLimitDecision(
    LIMIT.unfinishedMultiplayerGames,
    () => held().multiplayer
  );
  return () => decideUnfinishedGames(limit(), held().gameSessions);
}

export function useMatchedGameAllowance(
  begunAt: Accessor<readonly unknown[]>
): {
  readonly decision: Accessor<Decision>;
  readonly usage: Accessor<Decision>;
  readonly left: Accessor<MatchedGamesLeft | null>;
} {
  const { policy, subject } = usePermissionInputs();
  const clock = useClock();
  const ledger = useQuotaLedger(useMyId());
  const at = () => {
    const nowMs = clock.now();
    return {
      startedAt: begunAt(),
      nowMs,
      bonus: ledger.usedIn(
        adRewardQuota(ACTION.matchedGameStart),
        utcDayStartMs(nowMs)
      ),
    };
  };
  return {
    decision: () => decideMatchedGameAllowance(policy(), subject(), at()),
    usage: () =>
      decideMatchedGameAllowance(policy(), subject(), { ...at(), amount: 0 }),
    left: () => matchedGamesLeftShown(policy(), subject(), at()),
  };
}

export function useDecision(
  key: AppGrantKey,
  scope?: AccessScopeAccessor
): Accessor<Decision> {
  return useDecisionRead(key, scope).decision;
}

export function useDecisionRead(key: AppGrantKey, scope?: AccessScopeAccessor) {
  const { policy, subject, isLoading } = usePermissionInputs(scope);
  const privacyDecision =
    key === PERMISSION.profileDeleteAccount ||
    key === PERMISSION.profileExportData
      ? usePrivacyDecision()
      : null;
  const read = () => {
    const decision = decide(policy(), subject(), key);
    return privacyDecision === null ? decision : privacyDecision(key, decision);
  };
  return { decision: read, isLoading };
}

export function useCan(
  key: AppGrantKey,
  scope?: AccessScopeAccessor
): Accessor<boolean> {
  const decision = useDecision(key, scope);
  return createMemo(() => decision().allowed);
}
