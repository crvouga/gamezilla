import type { HarnessRoomGateway } from '@libs/harness-ts/composition';
import type { ServerOperation } from '@libs/permissions-shared-ts/server';
import { OperationRefused } from '@libs/permissions-shared-ts/server';
import { spaceRoomGrants } from '@libs/spaces-server-ts/space-room-grants';
import { Increment } from '@libs/spaces-shared-ts/counter';
import type { GameDefinition } from '@libs/spaces-shared-ts/game';
import {
  CLASSROOM_SCREEN,
  SelectGame,
  ShowGameScreen,
} from '@libs/spaces-shared-ts/games';
import { createSpaceRoomAuthorizer } from '@libs/spaces-shared-ts/space-room-authorize';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { Message } from '@pkgs/message-shared-ts/message';
import { createInProcessRoomNode } from './in-process-room-node';
import { answerOfRoomCommand } from './room-command-probe';
import { memberIdOf, SPACE_ID } from './space-decision-world';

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
