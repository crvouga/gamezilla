import { useMyId } from '@libs/auth-client-ts/use-current-user';
import {
  ContentTrailAttr,
  ShowContentTrail,
} from '@libs/game-puzzle-shared-ts/content-trail-selection';
import { useSpaceRoomSessionId } from '@libs/spaces-client-ts/space-room-context';
import {
  useSpaceRoomDispatch,
  useSpaceRoomSelector,
} from '@libs/spaces-client-ts/use-space-room-selector';
import {
  type NavigationState,
  useNavigationState,
} from '@pkgs/ui-root-client-ts/app-router';
import type { Accessor } from 'solid-js';

export function pickContentTrail(
  shared: string | null | undefined,
  local: string | undefined
): string | undefined {
  if (shared === undefined) return local;
  return shared ?? undefined;
}

export function useContentTrailState(
  gameId: Accessor<string>
): NavigationState {
  const local = useNavigationState('puzzle-trail');
  const myId = useMyId();
  const space = useSpaceRoomSessionId();
  const trails = useSpaceRoomSelector(ContentTrailAttr.byPerson.from);
  const dispatch = useSpaceRoomDispatch();
  return {
    value: () => pickContentTrail(trails()[myId()]?.[gameId()], local.value()),
    set: (next) => {
      local.set(next);
      if (space() === null) return;
      dispatch(ShowContentTrail({ game: gameId(), trail: next ?? null }));
    },
  };
}
