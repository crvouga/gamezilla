import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { z } from 'zod';

import { spaceUserEntityId } from './participation-ids';
import {
  closeSession,
  memberId,
  spaceIdArgs,
  stopSpace,
} from './space-mutation-helpers';
import {
  decideSpacePermission,
  requireSpacePermission,
} from './space-permission';
import { changeSpaceRoomMembership } from './space-withdrawal';
import { playerLeftEvent } from './telemetry';
export const leaveSpaceMutation = defineMutation({
  name: 'leaveSpace',
  args: spaceIdArgs.extend({
    stopIfLastSeat: z.boolean().optional(),
    endIfLastSeat: z.boolean().optional(),
  }),
  async run({ tx, env }, { spaceId, stopIfLastSeat: stopFlag, endIfLastSeat }) {
    const stopIfLastSeat = stopFlag === true || endIfLastSeat === true;
    await requireSpacePermission(tx, env, {
      spaceId,
      permission: PERMISSION.spacesLeave,
      message: 'You are not in this space.',
    });
    const mayStop = (
      await decideSpacePermission(tx, env, {
        spaceId,
        permission: PERMISSION.spacesStop,
      })
    ).allowed;
    if (stopIfLastSeat && !mayStop) {
      throw new MutationError(
        'SPACE_WRITE_DENIED',
        'Not allowed to stop this space.'
      );
    }
    if (mayStop) {
      await stopSpace(tx, env, spaceId);
      return;
    }
    const now = env.now().toISOString();
    const actorMemberId = memberId(env);
    const membershipEventId = await changeSpaceRoomMembership(
      { tx, env },
      spaceId,
      'left',
      actorMemberId
    );
    await tx.run(sql`
      UPDATE spaces_users
      SET deleted_at = ${now}, joined = ${false},
        participation_revision = participation_revision + 1
      WHERE id = ${spaceUserEntityId(spaceId, actorMemberId)}
        AND deleted_at IS NULL
    `);
    await closeSession(tx, env, spaceId);
    await playerLeftEvent.record(
      { tx, env },
      {
        id: membershipEventId,
        attributes: { 'space.id': spaceId, 'subject.id': env.actorId },
      }
    );
  },
});
