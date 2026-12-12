import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { useSpacePresence } from '@libs/spaces-client-ts/public-use-space-presence';
import { useSpaceRoomSessionId } from '@libs/spaces-client-ts/space-room-context';
import { useSpaceCan } from '@libs/spaces-client-ts/use-space-can';
import { useSpaceRoomSelector } from '@libs/spaces-client-ts/use-space-room-selector';
import { RoomMetaAttr } from '@pkgs/room-root-client-ts/room-meta';
import { useSpaceSessionStatus } from '@pkgs/space-ui-client-ts/space-shell';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { type Accessor, createMemo } from 'solid-js';

export type PuzzleSpaceRole = 'host' | 'guest' | 'unknown';

export function usePuzzleSpaceRole(): Accessor<PuzzleSpaceRole> {
  const spaceId = useSpaceRoomSessionId();
  const presence = useSpacePresence(() => spaceId() ?? '');
  return createMemo(() => {
    if (spaceId() === null) return 'unknown';
    const current = presence();
    return current.status === 'active' ? current.role : 'unknown';
  });
}

/** Whether this person leads the space's puzzle and its review. */
export function useCanLeadSpacePuzzle(): Accessor<boolean> {
  const spaceId = useSpaceRoomSessionId();
  return useSpaceCan(() => spaceId() ?? '', PERMISSION.spacesLeadPuzzle);
}

export function useIsPuzzleDriver(): Accessor<boolean> {
  const spaceId = useSpaceRoomSessionId();
  const leads = useCanLeadSpacePuzzle();
  const session = useSpaceSessionStatus();
  const synced = useSpaceRoomSelector(RoomMetaAttr.isSynced.from);
  const engine = useSyncEngine();
  return createMemo(
    () =>
      spaceId() !== null &&
      leads() &&
      !session?.readOnly &&
      (!engine.status().online || synced())
  );
}
