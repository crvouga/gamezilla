import { roomTopic } from '@libs/spaces-shared-ts/space-room-topic';
import { SPACE_TELEMETRY } from '@libs/spaces-shared-ts/telemetry';
import { defineSubServer } from '@libs/sub-shared-ts/server';
import type { RoomServicePort } from '@pkgs/room-root-shared-ts/room-service';
import { MySpaceIdsLoader } from './load-my-space-ids-sql';
import { recommendedSpacesRunner } from './recommended-spaces-runner';
import type { SpaceBlockRelation } from './space-restrictions';
import { registerSpaceRestrictions } from './space-restrictions';
import { spaceRoomGrants } from './space-room-grants';
import { registerSpaceWithdrawal } from './space-withdrawal-consumer';

export function createSpacesServer(
  rooms: RoomServicePort,
  blocks: SpaceBlockRelation | null = null
) {
  return defineSubServer({
    telemetryEvents: SPACE_TELEMETRY,
    name: 'spaces',
    queryRunners: [recommendedSpacesRunner],
    pubsubTopics: async (ctx) => {
      const spaceIds = await new MySpaceIdsLoader(ctx.db).load(ctx.actorId);
      return spaceIds.map((id) => roomTopic(id));
    },
    roomGrants: spaceRoomGrants,
    registerOutbox: (registry) => {
      registerSpaceWithdrawal(registry, rooms, blocks);
      if (blocks !== null) registerSpaceRestrictions(registry, rooms, blocks);
    },
  });
}
