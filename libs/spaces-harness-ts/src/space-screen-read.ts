import type { ProductHarness } from '@libs/harness-ts/harness';
import { actorLocalSql } from '@libs/harness-ts/identity';
import { bringToFront, visible } from '@libs/harness-ts/observations';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { stopOffered } from './space-stopping-ui-reads';

export type SpaceScreen =
  | 'stopped'
  | 'viewingPresence'
  | 'space'
  | 'lobby'
  | 'left'
  | 'droppedOut'
  | 'elsewhere';

async function isDroppedOut(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  if (
    (await visible(s, actorId, [Handles.spaceHostOffline])) ||
    (await visible(s, actorId, [Handles.spacesNeedConnection]))
  )
    return true;
  const connectionMissing = await visible(s, actorId, [
    Handles.statusConnectionMissing,
  ]);
  return (
    connectionMissing &&
    (await visible(s, actorId, [Handles.spaceClose])) &&
    !(await stopOffered(s, actorId))
  );
}

export async function spaceScreenOf(
  s: ProductHarness,
  actorId: string
): Promise<SpaceScreen> {
  await bringToFront(s, actorId);
  if (await visible(s, actorId, [Handles.spaceStopped])) return 'stopped';
  if (await visible(s, actorId, [Handles.spaceJoinPrompt])) return 'left';
  if (await isDroppedOut(s, actorId)) return 'droppedOut';
  if (await visible(s, actorId, [Handles.spaceMembersClose]))
    return 'viewingPresence';
  if (await visible(s, actorId, [Handles.spaceClose])) return 'space';
  if (await visible(s, actorId, [Handles.spaceStart])) return 'lobby';
  if (await visible(s, actorId, [Handles.spaceJoin])) return 'left';
  return 'elsewhere';
}

export async function spacePresenceDiagnostics(
  s: ProductHarness
): Promise<string> {
  const routes = await Promise.all(
    [...s.actors.values()].map(async (actor) => ({
      actor: actor.id,
      path: await actor.currentPath(),
    }))
  );
  const rooms = s.harness.roomNode.listTopics().map((topic) => ({
    topic,
    room: s.harness.roomNode.inspect(topic),
  }));
  const participation = await Promise.all(
    [...s.actors.values()].map(async (actor) => ({
      actor: actor.id,
      rows: await actorLocalSql(s, actor.id)?.query(sql<
        Record<string, unknown>
      >`
        SELECT u.user_id, u.space_id, u.joined, u.participation_revision,
          u.deleted_at, o.device_id, o.participation_revision AS open_revision,
          o.deleted_at AS open_deleted_at
        FROM spaces_users AS u
        LEFT JOIN spaces_open_sessions AS o ON o.space_id = u.space_id
      `),
    }))
  );
  return JSON.stringify({ routes, rooms, participation });
}
