import { describe, expect, test } from 'bun:test';
import type { NotificationActionContext } from '@libs/notifications-server-ts/action-registry';
import { registerNotificationActionHandler } from '@libs/notifications-server-ts/action-registry';
import { NOTIFICATIONS_SERVER } from '@libs/notifications-server-ts/sub-server';
import { NotificationsError } from '@libs/notifications-shared-ts/notifications-errors';
import { performNotificationAction } from '@libs/notifications-shared-ts/perform-notification-action';
import { NOTIFICATIONS_SUB } from '@libs/notifications-shared-ts/sub';
import { setServerPubSub } from '@libs/pubsub-server-ts/server-pubsub';
import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { NotificationsEngine } from './notifications-engine';
import { openNotificationsEngine } from './notifications-engine';
import { notificationIdOf, seedNotification } from './seed-notifications';

type Behaviour = (ctx: NotificationActionContext) => Promise<{
  readonly notifyUserIds: readonly string[];
  readonly tables?: readonly string[];
}>;

type World = {
  readonly engine: NotificationsEngine;
  readonly published: string[];
  readonly calls: NotificationActionContext[];
  behaviour: Behaviour;
};

function recordingPubSub(topics: string[]): PubSub {
  return {
    publish: async (topic) => {
      topics.push(String(topic));
    },
    subscribe: () => {
      throw new Error('publish-only');
    },
    status: () => 'connected',
    onStatus: () => () => undefined,
    close: () => undefined,
  };
}

async function withWorld<T>(body: (world: World) => Promise<T>): Promise<T> {
  const engine = await openNotificationsEngine();
  const world: World = {
    engine,
    published: [],
    calls: [],
    behaviour: async () => ({ notifyUserIds: ['alice', 'bob'] }),
  };
  setServerPubSub(recordingPubSub(world.published));
  registerNotificationActionHandler('friends', async (ctx) => {
    world.calls.push(ctx);
    return world.behaviour(ctx);
  });
  try {
    await seedNotification(engine.db, engine.clock, {
      userId: 'alice',
      sourceId: 'r1',
    });
    return await body(world);
  } finally {
    setServerPubSub(undefined);
    await engine.dispose();
  }
}

const ALICE_ITEM = notificationIdOf('alice', 'r1');

function mentions(topics: readonly string[], person: string): boolean {
  return topics.some((topic) => topic.includes(person));
}

async function perform(
  world: World,
  args: { notificationId: string; actionId: string },
  options?: { actorId?: string; mutationId?: string }
) {
  const submitted = await world.engine.submit(
    performNotificationAction,
    args,
    options
  );
  await world.engine.settle();
  return submitted;
}

describe('the inbox actions are registered like every server operation', () => {
  test('the notifications sub carries the contract and the server its executor', async () => {
    const contracts = await NOTIFICATIONS_SUB.mutations();
    expect(contracts).toContain(performNotificationAction);
    expect(
      NOTIFICATIONS_SERVER.mutationExecutors?.map(
        (executor) => executor.contract
      )
    ).toEqual([performNotificationAction]);
    expect(NOTIFICATIONS_SERVER.routes).toBeUndefined();
  });
});

describe('performNotificationAction', () => {
  test('runs the namespace handler as the actor and succeeds', () =>
    withWorld(async (w) => {
      const submitted = await perform(w, {
        notificationId: ALICE_ITEM,
        actionId: 'accept',
      });
      expect(submitted.applied).toBe(true);
      expect(w.calls).toHaveLength(1);
      expect(w.calls[0]).toMatchObject({
        actorId: 'alice',
        deviceId: 'device-1',
        actionId: 'accept',
        interaction: { id: ALICE_ITEM, sourceNamespace: 'friends' },
      });
      expect(w.calls[0]?.createId()).toBe(`${submitted.mutationId}:1`);
      expect(w.calls[0]?.clock.now()).toBe(w.engine.clock.now());
      expect(
        await w.engine.outcomeOf(
          performNotificationAction,
          submitted.mutationId
        )
      ).toEqual({
        phase: 'succeeded',
        result: { notificationId: ALICE_ITEM },
      });
    }));

  test('wakes every person the handler names', () =>
    withWorld(async (w) => {
      await perform(w, { notificationId: ALICE_ITEM, actionId: 'accept' });
      expect(mentions(w.published, 'alice')).toBe(true);
      expect(mentions(w.published, 'bob')).toBe(true);
    }));

  test('a duplicate upload of the same operation acts once', () =>
    withWorld(async (w) => {
      const args = { notificationId: ALICE_ITEM, actionId: 'accept' };
      await perform(w, args, { mutationId: 'op-same' });
      await perform(w, args, { mutationId: 'op-same' });
      expect(w.calls).toHaveLength(1);
    }));
});

describe('performNotificationAction refusals at acceptance', () => {
  test('refuses a notification that does not exist, before any handler runs', () =>
    withWorld(async (w) => {
      const submitted = await perform(w, {
        notificationId: 'friends:friend-request:none:alice',
        actionId: 'accept',
      });
      expect(submitted.refused?.code).toBe('NOTIFICATIONS_NOT_FOUND');
      expect(w.calls).toHaveLength(0);
    }));

  test("refuses another person's notification as not found", () =>
    withWorld(async (w) => {
      const submitted = await perform(
        w,
        { notificationId: ALICE_ITEM, actionId: 'accept' },
        { actorId: 'mallory' }
      );
      expect(submitted.refused?.code).toBe('NOTIFICATIONS_NOT_FOUND');
      expect(w.calls).toHaveLength(0);
    }));

  test('refuses an action the notification does not offer', () =>
    withWorld(async (w) => {
      const submitted = await perform(w, {
        notificationId: ALICE_ITEM,
        actionId: 'delete-everything',
      });
      expect(submitted.refused?.code).toBe('NOTIFICATIONS_UNKNOWN_ACTION');
      expect(w.calls).toHaveLength(0);
    }));

  test('refuses malformed arguments at acceptance', () =>
    withWorld(async (w) => {
      const submitted = await perform(w, {
        notificationId: '',
        actionId: 'accept',
      });
      expect(submitted.refused?.code).toBe('INVALID_ARGS');
    }));
});

describe('performNotificationAction handler outcomes', () => {
  test('a namespace with no handler is a definitive refusal', () =>
    withWorld(async (w) => {
      await seedNotification(w.engine.db, w.engine.clock, {
        userId: 'alice',
        namespace: 'unhandled',
        sourceId: 'u1',
      });
      const submitted = await perform(w, {
        notificationId: notificationIdOf('alice', 'u1', 'unhandled'),
        actionId: 'accept',
      });
      expect(
        await w.engine.outcomeOf(
          performNotificationAction,
          submitted.mutationId
        )
      ).toMatchObject({
        phase: 'rejected',
        code: 'NOTIFICATIONS_HANDLER_MISSING',
      });
    }));
});

describe('performNotificationAction handler refusals', () => {
  test('a domain refusal by the handler is reported with its code and message', () =>
    withWorld(async (w) => {
      w.behaviour = async () => {
        throw new MutationError(
          'FRIENDS_FORBIDDEN',
          'Friend request is not pending.'
        );
      };
      const submitted = await perform(w, {
        notificationId: ALICE_ITEM,
        actionId: 'accept',
      });
      expect(
        await w.engine.outcomeOf(
          performNotificationAction,
          submitted.mutationId
        )
      ).toEqual({
        phase: 'rejected',
        code: 'FRIENDS_FORBIDDEN',
        message: 'Friend request is not pending.',
      });
      expect(w.published).toEqual([]);
    }));

  test('a notifications refusal by the handler is a definitive refusal', () =>
    withWorld(async (w) => {
      w.behaviour = async () => {
        throw new NotificationsError(
          'NOTIFICATIONS_INVALID_PAYLOAD',
          'Missing requestId in notification payload'
        );
      };
      const submitted = await perform(w, {
        notificationId: ALICE_ITEM,
        actionId: 'accept',
      });
      expect(
        await w.engine.outcomeOf(
          performNotificationAction,
          submitted.mutationId
        )
      ).toMatchObject({
        phase: 'rejected',
        code: 'NOTIFICATIONS_INVALID_PAYLOAD',
      });
    }));
});

describe('performNotificationAction retries and ordering', () => {
  test('an unexpected failure is retried, then succeeds without acting twice', () =>
    withWorld(async (w) => {
      let attempts = 0;
      w.behaviour = async () => {
        attempts += 1;
        if (attempts === 1) throw new Error('connection reset');
        return { notifyUserIds: ['alice'] };
      };
      const submitted = await perform(w, {
        notificationId: ALICE_ITEM,
        actionId: 'accept',
      });
      expect(
        await w.engine.outcomeOf(
          performNotificationAction,
          submitted.mutationId
        )
      ).toMatchObject({ phase: 'retrying', reason: 'reconciling' });
      w.engine.advance(2_000);
      await w.engine.settle();
      expect(
        await w.engine.outcomeOf(
          performNotificationAction,
          submitted.mutationId
        )
      ).toMatchObject({ phase: 'succeeded' });
      expect(attempts).toBe(2);
    }));

  test('operations on one notification run in the order they were accepted', () =>
    withWorld(async (w) => {
      const order: string[] = [];
      w.behaviour = async (ctx) => {
        order.push(ctx.actionId);
        return { notifyUserIds: [] };
      };
      await w.engine.submit(performNotificationAction, {
        notificationId: ALICE_ITEM,
        actionId: 'accept',
      });
      await w.engine.submit(performNotificationAction, {
        notificationId: ALICE_ITEM,
        actionId: 'decline',
      });
      await w.engine.settle();
      expect(order).toEqual(['accept', 'decline']);
    }));
});
