import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import type { SpaceViewerCan } from '@pkgs/space-ui-client-ts/space-types';
import { useSpaceCan } from './use-space-can';

export function useSpaceViewerCan(
  spaceId: string | (() => string)
): SpaceViewerCan {
  const chooseGame = useSpaceCan(spaceId, PERMISSION.spacesSelectGame);
  const setUpGame = useSpaceCan(spaceId, PERMISSION.gameSessionConfigure);
  const managePeople = useSpaceCan(spaceId, PERMISSION.spacesManageMembers);
  return {
    get chooseGame() {
      return chooseGame();
    },
    get setUpGame() {
      return setUpGame();
    },
    get managePeople() {
      return managePeople();
    },
  };
}
