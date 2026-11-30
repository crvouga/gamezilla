import type { HarnessSlice } from '@libs/harness-ts/slices';
import { createSpacesClient } from '@libs/spaces-client-ts/sub-client';
import type { SpaceBlockRelation } from '@libs/spaces-server-ts/space-restrictions';
import { createSpacesServer } from '@libs/spaces-server-ts/sub-server';
import type {
  GameClientDefinition,
  GameDefinition,
} from '@libs/spaces-shared-ts/game';
import { SPACES_SUB } from '@libs/spaces-shared-ts/sub';
import { createInProcessRoomNode } from './in-process-room-node';
import { SPACES_HARNESS_ACTIONS } from './space-actions';
import { askToJoinWithoutAnswer } from './space-join-interruption';

export function spacesHarnessSlice(registry: {
  readonly games: readonly GameDefinition[];
  readonly clients: readonly GameClientDefinition[];
  readonly blocks?: SpaceBlockRelation;
}): HarnessSlice {
  return {
    name: 'spaces',
    sub: SPACES_SUB,
    client: createSpacesClient({
      registry: {
        games: [...registry.games],
        clients: [...registry.clients],
      },
    }),
    server: (deps) => createSpacesServer(deps.rooms, registry.blocks ?? null),
    roomNode: (env, gateway) =>
      createInProcessRoomNode(env, { games: registry.games, gateway }),
    actions: [...SPACES_HARNESS_ACTIONS, askToJoinWithoutAnswer],
  };
}
