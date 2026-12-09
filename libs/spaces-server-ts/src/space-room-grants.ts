import { decideGrantsOnServer } from '@libs/permissions-server-ts/decide-on-server';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { SPACE_ROOM_GRANT_KEYS } from '@libs/spaces-shared-ts/space-room-authorize';
import { storedSpacePresence } from '@libs/spaces-shared-ts/stored-space-presence';
import type { RoomGrantsCtx } from '@libs/sub-shared-ts/server';
import sql from '@pkgs/sql-root-shared-ts/sql';

const SPACE_ROOM_TOPIC_PREFIX = 'space:';

function spaceIdOf(topic: string): string | null {
  if (!topic.startsWith(SPACE_ROOM_TOPIC_PREFIX)) return null;
  const spaceId = topic.slice(SPACE_ROOM_TOPIC_PREFIX.length);
  return spaceId.length > 0 ? spaceId : null;
}

export async function spaceRoomGrants(
  ctx: RoomGrantsCtx
): Promise<readonly string[]> {
  const spaceId = spaceIdOf(ctx.topic);
  if (spaceId === null) return [];
  const presence = await storedSpacePresence(ctx.db, spaceId, ctx.actor);
  const publicSpace = await ctx.db.query(sql<{ readonly id: string }>`
    SELECT id FROM spaces WHERE id = ${spaceId}
      AND visibility = ${'public'} AND deleted_at IS NULL AND (stopped_at IS NULL AND ended_at IS NULL)
  `);
  return decideGrantsOnServer(ctx.db, {
    actor: ctx.actor,
    keys: [
      ...(publicSpace.length > 0 ? [PERMISSION.spacesJoin] : []),
      ...SPACE_ROOM_GRANT_KEYS,
    ],
    nowMs: ctx.nowMs,
    scope: { spacePresence: presence },
  });
}
