import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import { FRIENDS_TABLES } from '@libs/friends-shared-ts/tables';
import type { HarnessRoomGateway } from '@libs/harness-ts/composition';
import {
  countInput,
  DMN_INPUT,
  spacePresenceOf,
} from '@libs/permissions-shared-ts/people';
import type {
  ServerCase,
  ServerOperation,
} from '@libs/permissions-shared-ts/server';
import { OperationRefused } from '@libs/permissions-shared-ts/server';
import { spaceRoomGrants } from '@libs/spaces-server-ts/space-room-grants';
import { Increment } from '@libs/spaces-shared-ts/counter';
import type { GameDefinition } from '@libs/spaces-shared-ts/game';
import {
  CLASSROOM_SCREEN,
  SelectGame,
  ShowGameScreen,
} from '@libs/spaces-shared-ts/games';
import {
  spaceOpenSessionEntityId,
  spaceUserEntityId,
} from '@libs/spaces-shared-ts/participation-ids';
import { createSpaceRoomAuthorizer } from '@libs/spaces-shared-ts/space-room-authorize';
import { SPACES_TABLES } from '@libs/spaces-shared-ts/tables';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { Message } from '@pkgs/message-shared-ts/message';
import { OUTBOX_TABLES } from '@pkgs/outbox-shared-ts/tables';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createInProcessRoomNode } from './in-process-room-node';
import { answerOfRoomCommand } from './room-command-probe';

export const SPACE_TABLES = [
  ...BILLING_TABLES,
  ...FRIENDS_TABLES,
  ...SPACES_TABLES,
  ...OUTBOX_TABLES,
];

export const SPACE_ID = 'the-space';

const OTHER_HOST = 'someone-else';

const SEEDED_AT = '2026-09-19T08:00:00.000Z';

export function memberIdOf(c: ServerCase): string {
  return c.env.accountId ?? c.env.actorId;
}

async function insertSpace(
  c: ServerCase,
  space: { readonly id: string; readonly hostId: string }
): Promise<void> {
  const own = space.hostId === memberIdOf(c);
  const hostDevice = own ? c.env.deviceId : 'someone-device';
  const hostAccount = own ? c.env.accountId : space.hostId;
  await c.db.run(sql`
    INSERT INTO spaces (
      id, title, host_id, host_member_id, host_account_id, visibility,
      stopped_at, ended_at, created_at, updated_at, deleted_at
    ) VALUES (
      ${space.id}, ${null}, ${hostDevice}, ${space.hostId}, ${hostAccount},
      ${'public'}, ${null}, ${null}, ${SEEDED_AT}, ${SEEDED_AT}, ${null}
    )
  `);
  await insertSpaceUser(c, { spaceId: space.id, userId: space.hostId });
}

async function insertSpaceUser(
  c: ServerCase,
  row: { readonly spaceId: string; readonly userId: string }
): Promise<void> {
  await c.db.run(sql`
    INSERT INTO spaces_users (
      id, space_id, user_id, created_by_account_id, joined, participation_revision,
      created_at, updated_at, deleted_at
    ) VALUES (
      ${spaceUserEntityId(row.spaceId, row.userId)}, ${row.spaceId},
      ${row.userId}, ${null}, ${true}, ${0}, ${SEEDED_AT}, ${SEEDED_AT}, ${null}
    )
  `);
}

export async function seedOpenSpaces(c: ServerCase): Promise<void> {
  const open = countInput(c.input, DMN_INPUT.open);
  for (let index = 0; index < open; index += 1) {
    await insertSpace(c, {
      id: `open-space-${String(index)}`,
      hostId: memberIdOf(c),
    });
  }
}

export async function seedPlaceInSpace(c: ServerCase): Promise<void> {
  const presence = spacePresenceOf(c.input);
  const hostId = presence === 'host' ? memberIdOf(c) : OTHER_HOST;
  await insertSpace(c, { id: SPACE_ID, hostId });
  if (presence === 'guest') {
    await insertSpaceUser(c, { spaceId: SPACE_ID, userId: memberIdOf(c) });
  }
}

export async function seedPlaceInSpaceOnDevice(c: ServerCase): Promise<void> {
  await seedPlaceInSpace(c);
  await c.db.run(sql`
    INSERT INTO spaces_open_sessions (
      id, space_id, device_id, opened_at, join_announced, participation_revision,
      created_at, updated_at, deleted_at
    ) VALUES (
      ${spaceOpenSessionEntityId(c.env.deviceId, SPACE_ID)}, ${SPACE_ID},
      ${c.env.deviceId}, ${SEEDED_AT}, ${true}, ${0}, ${SEEDED_AT}, ${SEEDED_AT},
      ${null}
    )
  `);
}

export function roomCommandOperation(
  payload: Message,
  options: { readonly games?: readonly GameDefinition[] } = {}
): ServerOperation {
  return async (c) => {
    const { clock, timers } = createHarnessClock({ startMs: c.nowMs });
    let ids = 0;
    const gateway: HarnessRoomGateway = {
      roomGrants: ({ topic, actor }) =>
        spaceRoomGrants({ db: c.db, topic, actor, nowMs: c.nowMs }) ??
        Promise.resolve([]),
    };
    const node = createInProcessRoomNode(
      {
        clock,
        timers,
        createId: () => `room-id-${String(++ids)}`,
        random: () => 0.5,
        seed: 1n,
      },
      { games: options.games ?? [], gateway }
    );
    try {
      const answer = await answerOfRoomCommand(node, {
        spaceId: SPACE_ID,
        identity: memberIdOf(c),
        installId: c.env.deviceId,
        payload,
        commandId: `room-command-${payload.type.replace(/[^a-z0-9-]/g, '-')}`,
        nowMs: c.nowMs,
        clock,
        timers,
      });
      if (answer.kind === 'rejected') {
        throw new OperationRefused(answer.error.type);
      }
    } finally {
      node.dispose();
    }
  };
}

export const chooseGame: ServerOperation = roomCommandOperation(
  SelectGame({ game: null })
);

export const takePartInSpace: ServerOperation = async (c) => {
  const topic = `space:${SPACE_ID}`;
  const grants = await spaceRoomGrants({
    db: c.db,
    topic,
    actor: {
      memberId: memberIdOf(c),
      deviceId: c.env.deviceId,
      accountId: c.env.accountId,
    },
    nowMs: c.nowMs,
  });
  const verdict = await createSpaceRoomAuthorizer([])(
    memberIdOf(c),
    topic,
    { id: 'take-part', ts: c.nowMs, payload: Increment({}) },
    grants
  );
  if (!verdict.ok) throw new OperationRefused(verdict.reason);
};

export const showSpaceScreen: ServerOperation = roomCommandOperation(
  ShowGameScreen({ screen: 'puzzle' })
);

export const leadSpaceClassroom: ServerOperation = roomCommandOperation(
  ShowGameScreen({ screen: CLASSROOM_SCREEN })
);
