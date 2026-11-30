import { actorUi, scenarioAction } from '@libs/harness-ts/actor-ui';
import { caps } from '@libs/harness-ts/observations';
import { HARNESS_ROOM_HOST_ID } from '@libs/harness-ts/server-nodes';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import sql from '@pkgs/sql-root-shared-ts/sql';

function spaceIdOf(link: string): string {
  const id = link.slice('/space/'.length);
  if (!link.startsWith('/space/') || id.length === 0) {
    throw new Error(`not a space link: ${link}`);
  }
  return id;
}

export const forgetSpace = scenarioAction({
  name: 'forgetSpace',
  act: async (s, link: string) => {
    const spaceId = spaceIdOf(link);
    const db = s.harness.serverSql.sqlClient;
    await db.run(
      sql`DELETE FROM spaces_open_sessions WHERE space_id = ${spaceId}`
    );
    await db.run(sql`DELETE FROM spaces_users WHERE space_id = ${spaceId}`);
    await db.run(sql`DELETE FROM spaces WHERE id = ${spaceId}`);
  },
});

export const tryReachingSpaceAgain = scenarioAction({
  name: 'tryReachingSpaceAgain',
  act: async (s, actorId: string) => {
    const ui = await actorUi(s, actorId);
    await ui.get(Handles.spaceUnreachableRetry).tap();
  },
});

export const cutRoomConnection = scenarioAction({
  name: 'cutRoomConnection',
  enabled: (s) => caps(s).includes('partition'),
  act: (s, actorId: string) => {
    s.harness.partition(HARNESS_ROOM_HOST_ID, actorId);
  },
});

export const restoreRoomConnection = scenarioAction({
  name: 'restoreRoomConnection',
  enabled: (s) => caps(s).includes('partition'),
  act: (s, actorId: string) => {
    s.harness.heal(HARNESS_ROOM_HOST_ID, actorId);
  },
});
