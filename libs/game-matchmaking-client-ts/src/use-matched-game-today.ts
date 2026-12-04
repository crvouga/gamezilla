import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { begunGamesSql } from '@libs/game-matchmaking-shared-ts/game-repository';
import { useMatchedGameAllowance } from '@libs/permissions-client-ts/use-can';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';

export function useMatchedGameToday() {
  const myId = useMyId();
  const begun = createQuery(() => begunGamesSql(myId()));
  const allowance = useMatchedGameAllowance(() =>
    begun.rows().map((row) => row.created_at)
  );
  return {
    decision: allowance.decision,
    usage: allowance.usage,
    left: () => (begun.isLoading() ? null : allowance.left()),
    isLoading: begun.isLoading,
  };
}
