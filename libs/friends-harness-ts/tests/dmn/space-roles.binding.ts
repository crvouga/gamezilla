import { spaceRolesApplicationLayer } from '@libs/permissions-harness-ts/application';
import { clientGatingLayer } from '@libs/permissions-harness-ts/client';
import { grantKeyOf } from '@libs/permissions-shared-ts/capabilities';
import { capabilityOf } from '@libs/permissions-shared-ts/people';
import type { ServerOperation } from '@libs/permissions-shared-ts/server';
import {
  allOperations,
  replayOperation,
  serverEnforcementLayer,
} from '@libs/permissions-shared-ts/server';
import { useSpaceCan } from '@libs/spaces-client-ts/use-space-can';
import {
  chooseGame,
  SPACE_ID,
  SPACE_TABLES,
  seedPlaceInSpace,
  seedPlaceInSpaceOnDevice,
} from '@libs/spaces-harness-ts/space-decision-world';
import { addSpaceUserMutation } from '@libs/spaces-shared-ts/add-space-user-mutation';
import { leaveSpaceMutation } from '@libs/spaces-shared-ts/leave-space-mutation';
import { removeSpaceUserMutation } from '@libs/spaces-shared-ts/remove-space-user-mutation';
import { renameSpaceMutation } from '@libs/spaces-shared-ts/rename-space-mutation';
import { stopSpaceMutation } from '@libs/spaces-shared-ts/stop-space-mutation';
import { bindDecisions } from '@pkgs/dmn-shared-ts/registry';

const OPERATIONS: Readonly<Record<string, ServerOperation>> = {
  'leave the space': replayOperation(leaveSpaceMutation, () => ({
    spaceId: SPACE_ID,
  })),
  'rename a space': replayOperation(renameSpaceMutation, () => ({
    spaceId: SPACE_ID,
    title: 'Renamed',
  })),
  'stop a space': replayOperation(stopSpaceMutation, () => ({
    spaceId: SPACE_ID,
  })),
  'manage who is in the space': allOperations([
    replayOperation(addSpaceUserMutation, () => ({
      spaceId: SPACE_ID,
      userId: 'newcomer',
    })),
    replayOperation(removeSpaceUserMutation, () => ({
      spaceId: SPACE_ID,
      userId: 'newcomer',
    })),
  ]),
  'make the game choice': chooseGame,
};

bindDecisions({
  spec: 'space-roles',
  layers: {
    'application decision': spaceRolesApplicationLayer(),
    'server enforcement': serverEnforcementLayer({
      tables: SPACE_TABLES,
      seed: seedPlaceInSpace,
      operationFor: (input) => OPERATIONS[capabilityOf(input)] ?? null,
    }),
    'client gating': clientGatingLayer({
      tables: SPACE_TABLES,
      seed: seedPlaceInSpaceOnDevice,
      probe: (input) => {
        const can = useSpaceCan(SPACE_ID, grantKeyOf(capabilityOf(input)));
        return () => ({ answer: can() ? 'yes' : 'no' });
      },
    }),
  },
});
