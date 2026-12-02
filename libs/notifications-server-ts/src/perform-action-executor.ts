import { notifyUserChannels } from '@libs/app-root-server-ts/notify-user-channels';
import type { Notification } from '@libs/notifications-shared-ts/notification';
import { NotificationsError } from '@libs/notifications-shared-ts/notifications-errors';
import { performNotificationAction } from '@libs/notifications-shared-ts/perform-notification-action';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import type { ExecuteCtx } from '@pkgs/sync-engine-results-shared-ts/mutation-executor';
import { implementMutation } from '@pkgs/sync-engine-server-ts/implement-mutation';
import {
  OperationFault,
  rejectOperation,
} from '@pkgs/sync-engine-server-ts/operation-errors';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import { z } from 'zod';
import { dispatchNotificationAction } from './action-registry';
import { findNotificationById } from './publish';

const performedSchema = z.object({
  notifyUserIds: z.array(z.string()),
  tables: z.array(z.string()),
});

type OfferedAction = {
  readonly notificationId: string;
  readonly actionId: string;
};

function sequentialIds(operationId: string): CreateId {
  let next = 0;
  return () => {
    next += 1;
    return `${operationId}:${String(next)}`;
  };
}

async function findOfferedAction(
  db: Pick<SqlTx, 'query'>,
  actorId: string,
  offered: OfferedAction
): Promise<Notification> {
  const interaction = await findNotificationById(
    db,
    actorId,
    offered.notificationId
  );
  if (interaction === null)
    throw new NotificationsError(
      'NOTIFICATIONS_NOT_FOUND',
      'Notification not found'
    );
  if (!interaction.actions.some((action) => action.id === offered.actionId))
    throw new NotificationsError(
      'NOTIFICATIONS_UNKNOWN_ACTION',
      `Unknown notification action: ${offered.actionId}`
    );
  return interaction;
}

function definitiveRefusal(error: unknown): unknown {
  if (error instanceof OperationFault) return error;
  if (error instanceof MutationError || error instanceof NotificationsError)
    return rejectOperation(error.code, error.message);
  return error;
}

async function performOffered(
  ctx: ExecuteCtx,
  offered: OfferedAction
): Promise<z.infer<typeof performedSchema>> {
  try {
    const interaction = await findOfferedAction(
      ctx.db,
      ctx.env.actorId,
      offered
    );
    const effects = await dispatchNotificationAction({
      db: ctx.sql,
      actorId: ctx.env.actorId,
      deviceId: ctx.env.deviceId,
      interaction,
      actionId: offered.actionId,
      clock: { now: () => ctx.env.now().getTime() },
      createId: sequentialIds(ctx.operation.id),
    });
    return {
      notifyUserIds: [...effects.notifyUserIds],
      tables: [...(effects.tables ?? [])],
    };
  } catch (error) {
    throw definitiveRefusal(error);
  }
}

export function performActionExecutor() {
  return implementMutation(performNotificationAction, {
    authorize: async ({ db, env }, offered) => {
      try {
        await findOfferedAction(db, env.actorId, offered);
      } catch (error) {
        throw error instanceof NotificationsError
          ? new MutationError(error.code, error.message)
          : error;
      }
    },
    execute: async (ctx, offered) => {
      const performed = await ctx.operation.step('perform', {
        run: () => performOffered(ctx, offered),
        result: performedSchema,
        reconcile: () => Promise.resolve({ found: false }),
      });
      await notifyUserChannels(
        performed.notifyUserIds,
        `notification-action:${offered.actionId}`,
        {
          sql: ctx.sql,
          now: () => ctx.env.now().getTime(),
          ...(performed.tables.length === 0
            ? {}
            : { tables: performed.tables }),
        }
      );
      return { notificationId: offered.notificationId };
    },
  });
}
