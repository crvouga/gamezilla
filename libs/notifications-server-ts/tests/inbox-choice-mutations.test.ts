import { describe, expect, test } from 'bun:test';
import {
  archiveNotification,
  dismissNotification,
  markAllNotificationsRead,
  markNotificationRead,
} from '@libs/notifications-shared-ts/notification-mutations';
import { inboxListSql } from '@libs/notifications-shared-ts/notifications-queries';
import { NOTIFICATIONS_SUB } from '@libs/notifications-shared-ts/sub';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { NotificationsEngine } from './notifications-engine';
import { openNotificationsEngine } from './notifications-engine';
import { required } from './required';
import { notificationIdOf, seedNotification } from './seed-notifications';

type Stamps = {
  readonly read_at: string | null;
  readonly archived_at: string | null;
  readonly dismissed_at: string | null;
  readonly updated_at: string;
};

async function withInbox<T>(
  body: (engine: NotificationsEngine) => Promise<T>
): Promise<T> {
  const engine = await openNotificationsEngine();
  try {
    for (const [userId, sourceId] of [
      ['alice', 'r1'],
      ['alice', 'r2'],
      ['bob', 'r3'],
    ] as const)
      await seedNotification(engine.db, engine.clock, { userId, sourceId });
    return await body(engine);
  } finally {
    await engine.dispose();
  }
}

async function stamps(
  engine: NotificationsEngine,
  userId: string,
  sourceId: string
): Promise<Stamps> {
  const rows = await engine.db.query(sql<Stamps>`
    SELECT read_at, archived_at, dismissed_at, updated_at
      FROM notifications WHERE id = ${notificationIdOf(userId, sourceId)}`);
  return required(rows[0], `the stamps of ${userId} ${sourceId}`);
}

function nowIso(engine: NotificationsEngine): string {
  return new Date(engine.clock.now()).toISOString();
}

function idsOf(rows: readonly { readonly id: unknown }[]): unknown[] {
  return rows.map((row) => row.id);
}

const ALICE_R1 = notificationIdOf('alice', 'r1');

describe('inbox choices are replicated writes', () => {
  test('each waits for a connection and answers after the server verdict', async () => {
    for (const choice of [
      markNotificationRead,
      markAllNotificationsRead,
      archiveNotification,
      dismissNotification,
    ]) {
      expect(choice.requiresOnline).toBe(true);
      expect(choice.pendingUx).toBe('pending');
      expect(choice.execution).not.toBe('server');
    }
    const registered = (await NOTIFICATIONS_SUB.mutations()).map(
      (mutation) => mutation.name
    );
    expect(registered).toEqual([
      'markNotificationRead',
      'markAllNotificationsRead',
      'archiveNotification',
      'dismissNotification',
      'performNotificationAction',
    ]);
  });
});

describe('markNotificationRead', () => {
  test('opens one notification and leaves the others waiting', () =>
    withInbox(async (engine) => {
      const submitted = await engine.submit(markNotificationRead, {
        notificationId: ALICE_R1,
      });
      expect(submitted.applied).toBe(true);
      expect((await stamps(engine, 'alice', 'r1')).read_at).toBe(
        nowIso(engine)
      );
      expect((await stamps(engine, 'alice', 'r2')).read_at).toBeNull();
      expect((await stamps(engine, 'bob', 'r3')).read_at).toBeNull();
    }));

  test('a duplicate upload changes nothing more', () =>
    withInbox(async (engine) => {
      const args = { notificationId: ALICE_R1 };
      await engine.submit(markNotificationRead, args, { mutationId: 'same' });
      const first = await stamps(engine, 'alice', 'r1');
      engine.advance(60_000);
      const again = await engine.submit(markNotificationRead, args, {
        mutationId: 'same',
      });
      expect(again.applied).toBe(true);
      expect(await stamps(engine, 'alice', 'r1')).toEqual(first);
    }));

  test('refuses a notification that is not there, or is another persons', () =>
    withInbox(async (engine) => {
      const missing = await engine.submit(markNotificationRead, {
        notificationId: 'friends:friend-request:none:alice',
      });
      expect(missing.refused?.code).toBe('NOTIFICATIONS_NOT_FOUND');
      const foreign = await engine.submit(
        markNotificationRead,
        { notificationId: ALICE_R1 },
        { actorId: 'bob' }
      );
      expect(foreign.refused?.code).toBe('NOTIFICATIONS_NOT_FOUND');
      expect((await stamps(engine, 'alice', 'r1')).read_at).toBeNull();
    }));
});

describe('markAllNotificationsRead', () => {
  test('opens only what is waiting in the actors own inbox', () =>
    withInbox(async (engine) => {
      await engine.submit(archiveNotification, {
        notificationId: notificationIdOf('alice', 'r2'),
      });
      const archived = await stamps(engine, 'alice', 'r2');
      engine.advance(1_000);
      await engine.submit(markAllNotificationsRead, {});
      expect((await stamps(engine, 'alice', 'r1')).read_at).toBe(
        nowIso(engine)
      );
      expect(await stamps(engine, 'alice', 'r2')).toEqual(archived);
      expect((await stamps(engine, 'bob', 'r3')).read_at).toBeNull();
    }));

  test('leaves an item opened earlier with its first opening time', () =>
    withInbox(async (engine) => {
      await engine.submit(markNotificationRead, { notificationId: ALICE_R1 });
      const opened = (await stamps(engine, 'alice', 'r1')).read_at;
      engine.advance(5_000);
      await engine.submit(markAllNotificationsRead, {});
      expect((await stamps(engine, 'alice', 'r1')).read_at).toBe(opened);
    }));

  test('skips dismissed and inactive items', () =>
    withInbox(async (engine) => {
      await engine.submit(dismissNotification, {
        notificationId: notificationIdOf('alice', 'r2'),
      });
      await engine.db.run(
        sql`UPDATE notifications SET active = FALSE WHERE id = ${ALICE_R1}`
      );
      const dismissed = await stamps(engine, 'alice', 'r2');
      await engine.submit(markAllNotificationsRead, {});
      expect(await stamps(engine, 'alice', 'r2')).toEqual(dismissed);
      expect((await stamps(engine, 'alice', 'r1')).read_at).toBeNull();
    }));
});

describe('archiveNotification', () => {
  test('sets the item aside, opened, in the archived inbox only', () =>
    withInbox(async (engine) => {
      await engine.submit(archiveNotification, { notificationId: ALICE_R1 });
      const archived = await stamps(engine, 'alice', 'r1');
      expect(archived.archived_at).toBe(nowIso(engine));
      expect(archived.read_at).toBe(nowIso(engine));
      const all = await engine.db.query(inboxListSql('alice', 'all'));
      const kept = await engine.db.query(inboxListSql('alice', 'archived'));
      expect(idsOf(all)).not.toContain(ALICE_R1);
      expect(idsOf(kept)).toEqual([ALICE_R1]);
    }));

  test('keeps the time the item was first opened', () =>
    withInbox(async (engine) => {
      await engine.submit(markNotificationRead, { notificationId: ALICE_R1 });
      const opened = (await stamps(engine, 'alice', 'r1')).read_at;
      engine.advance(5_000);
      await engine.submit(archiveNotification, { notificationId: ALICE_R1 });
      expect((await stamps(engine, 'alice', 'r1')).read_at).toBe(opened);
    }));

  test('refuses a notification that is not there', () =>
    withInbox(async (engine) => {
      const missing = await engine.submit(archiveNotification, {
        notificationId: 'friends:friend-request:none:alice',
      });
      expect(missing.refused?.code).toBe('NOTIFICATIONS_NOT_FOUND');
    }));
});

describe('dismissNotification', () => {
  test('removes the item from every inbox list', () =>
    withInbox(async (engine) => {
      await engine.submit(dismissNotification, { notificationId: ALICE_R1 });
      const dismissed = await stamps(engine, 'alice', 'r1');
      expect(dismissed.dismissed_at).toBe(nowIso(engine));
      expect(dismissed.read_at).toBe(nowIso(engine));
      for (const filter of ['all', 'action_required', 'archived'] as const) {
        const rows = await engine.db.query(inboxListSql('alice', filter));
        expect(idsOf(rows)).not.toContain(ALICE_R1);
      }
    }));

  test('refuses a notification that is not there, or is another persons', () =>
    withInbox(async (engine) => {
      const foreign = await engine.submit(
        dismissNotification,
        { notificationId: ALICE_R1 },
        { actorId: 'bob' }
      );
      expect(foreign.refused?.code).toBe('NOTIFICATIONS_NOT_FOUND');
      expect((await stamps(engine, 'alice', 'r1')).dismissed_at).toBeNull();
    }));
});
