import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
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

let engine: NotificationsEngine;
let published: string[];
let calls: NotificationActionContext[];
let behaviour: (ctx: NotificationActionContext) => Promise<{
  readonly notifyUserIds: readonly string[];
  readonly tables?: readonly string[];
}>;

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

beforeEach(async () => {
  engine = await openNotificationsEngine();
  published = [];
  calls = [];
  behaviour = async () => ({ notifyUserIds: ['alice', 'bob'] });
  setServerPubSub(recordingPubSub(published));
  registerNotificationActionHandler('friends', async (ctx) => {
    calls.push(ctx);
    return behaviour(ctx);
  });
  await seedNotification(engine.db, engine.clock, {
    userId: 'alice',
    sourceId: 'r1',
  });
});

afterEach(async () => {
  setServerPubSub(undefined);
  await engine.dispose();
});

const ALICE_ITEM = notificationIdOf('alice', 'r1');

async function perform(
  args: { notificationId: string; actionId: string },
  options?: { actorId?: string; mutationId?: string }
) {
  const submitted = await engine.submit(
    performNotificationAction,
    args,
    options
  );
  await engine.settle();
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
  test('runs the namespace handler as the actor and succeeds', async () => {
    const submitted = await perform({
      notificationId: ALICE_ITEM,
      actionId: 'accept',
    });
    expect(submitted.applied).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      actorId: 'alice',
      deviceId: 'device-1',
      actionId: 'accept',
      interaction: { id: ALICE_ITEM, sourceNamespace: 'friends' },
    });
    expect(calls[0]?.createId()).toBe(`${submitted.mutationId}:1`);
    expect(calls[0]?.clock.now()).toBe(engine.clock.now());
    expect(
      await engine.outcomeOf(performNotificationAction, submitted.mutationId)
    ).toEqual({
      phase: 'succeeded',
      result: { notificationId: ALICE_ITEM },
    });
  });

  test('wakes every person the handler names', async () => {
    await perform({ notificationId: ALICE_ITEM, actionId: 'accept' });
    expect(published.some((topic) => topic.includes('alice'))).toBe(true);
    expect(published.some((topic) => topic.includes('bob'))).toBe(true);
  });

  test('a duplicate upload of the same operation acts once', async () => {
    const args = { notificationId: ALICE_ITEM, actionId: 'accept' };
    await perform(args, { mutationId: 'op-same' });
    await perform(args, { mutationId: 'op-same' });
    expect(calls).toHaveLength(1);
  });

  test('refuses a notification that does not exist, before any handler runs', async () => {
    const submitted = await perform({
      notificationId: 'friends:friend-request:none:alice',
      actionId: 'accept',
    });
    expect(submitted.refused?.code).toBe('NOTIFICATIONS_NOT_FOUND');
    expect(calls).toHaveLength(0);
  });

  test("refuses another person's notification as not found", async () => {
    const submitted = await perform(
      { notificationId: ALICE_ITEM, actionId: 'accept' },
      { actorId: 'mallory' }
    );
    expect(submitted.refused?.code).toBe('NOTIFICATIONS_NOT_FOUND');
    expect(calls).toHaveLength(0);
  });

  test('refuses an action the notification does not offer', async () => {
    const submitted = await perform({
      notificationId: ALICE_ITEM,
      actionId: 'delete-everything',
    });
    expect(submitted.refused?.code).toBe('NOTIFICATIONS_UNKNOWN_ACTION');
    expect(calls).toHaveLength(0);
  });

  test('refuses malformed arguments at acceptance', async () => {
    const submitted = await perform({
      notificationId: '',
      actionId: 'accept',
    });
    expect(submitted.refused?.code).toBe('INVALID_ARGS');
  });

  test('a namespace with no handler is a definitive refusal', async () => {
    await seedNotification(engine.db, engine.clock, {
      userId: 'alice',
      namespace: 'unhandled',
      sourceId: 'u1',
    });
    const submitted = await perform({
      notificationId: notificationIdOf('alice', 'u1', 'unhandled'),
      actionId: 'accept',
    });
    expect(
      await engine.outcomeOf(performNotificationAction, submitted.mutationId)
    ).toMatchObject({
      phase: 'rejected',
      code: 'NOTIFICATIONS_HANDLER_MISSING',
    });
  });

  test('a domain refusal by the handler is reported with its code and message', async () => {
    behaviour = async () => {
      throw new MutationError(
        'FRIENDS_FORBIDDEN',
        'Friend request is not pending.'
      );
    };
    const submitted = await perform({
      notificationId: ALICE_ITEM,
      actionId: 'accept',
    });
    expect(
      await engine.outcomeOf(performNotificationAction, submitted.mutationId)
    ).toEqual({
      phase: 'rejected',
      code: 'FRIENDS_FORBIDDEN',
      message: 'Friend request is not pending.',
    });
    expect(published).toEqual([]);
  });

  test('a notifications refusal by the handler is a definitive refusal', async () => {
    behaviour = async () => {
      throw new NotificationsError(
        'NOTIFICATIONS_INVALID_PAYLOAD',
        'Missing requestId in notification payload'
      );
    };
    const submitted = await perform({
      notificationId: ALICE_ITEM,
      actionId: 'accept',
    });
    expect(
      await engine.outcomeOf(performNotificationAction, submitted.mutationId)
    ).toMatchObject({
      phase: 'rejected',
      code: 'NOTIFICATIONS_INVALID_PAYLOAD',
    });
  });

  test('an unexpected failure is retried, then succeeds without acting twice', async () => {
    let attempts = 0;
    behaviour = async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('connection reset');
      return { notifyUserIds: ['alice'] };
    };
    const submitted = await perform({
      notificationId: ALICE_ITEM,
      actionId: 'accept',
    });
    expect(
      await engine.outcomeOf(performNotificationAction, submitted.mutationId)
    ).toMatchObject({ phase: 'retrying', reason: 'reconciling' });
    engine.advance(2_000);
    await engine.settle();
    expect(
      await engine.outcomeOf(performNotificationAction, submitted.mutationId)
    ).toMatchObject({ phase: 'succeeded' });
    expect(attempts).toBe(2);
  });

  test('operations on one notification run in the order they were accepted', async () => {
    const order: string[] = [];
    behaviour = async (ctx) => {
      order.push(ctx.actionId);
      return { notifyUserIds: [] };
    };
    await engine.submit(performNotificationAction, {
      notificationId: ALICE_ITEM,
      actionId: 'accept',
    });
    await engine.submit(performNotificationAction, {
      notificationId: ALICE_ITEM,
      actionId: 'decline',
    });
    await engine.settle();
    expect(order).toEqual(['accept', 'decline']);
  });
});
