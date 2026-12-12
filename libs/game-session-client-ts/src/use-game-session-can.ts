import type { GameSession } from '@libs/game-session-shared-ts/game-session-state';
import { useCan } from '@libs/permissions-client-ts/use-can';
import type { AppPermission } from '@libs/permissions-shared-ts/permission-catalog';
import { useSpacePresence } from '@libs/spaces-client-ts/public-use-space-presence';
import type { Accessor } from 'solid-js';

export function useGameSessionCan(
  spaceId: Accessor<string>,
  game: Accessor<Pick<GameSession, 'creator'> | null>,
  permission: AppPermission
): Accessor<boolean> {
  const presence = useSpacePresence(spaceId);
  return useCan(permission, () => {
    const current = presence();
    return {
      spacePresence: current.status === 'loading' ? null : current.role,
      gameSessionCreatorId: game()?.creator ?? '',
    };
  });
}
