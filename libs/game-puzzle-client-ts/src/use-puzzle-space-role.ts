import { useSpacePresence } from '@libs/spaces-client-ts/public-use-space-presence';
import { useSpaceRoomSessionId } from '@libs/spaces-client-ts/space-room-context';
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

export function useIsPuzzleDriver(): Accessor<boolean> {
  const spaceId = useSpaceRoomSessionId();
  const role = usePuzzleSpaceRole();
  return createMemo(() => spaceId() !== null && role() === 'host');
}
