import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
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
import { notificationIdOf, seedNotification } from './seed-notifications';

type Stamps = {
  readonly read_at: string | null;
  readonly archived_at: string | null;
  readonly dismissed_at: string | null;
  readonly updated_at: string;
};

let engine: NotificationsEngine;

beforeEach(async () => {
  engine = await openNotificationsEngine();
  for (const [userId, sourceId] of [
    ['alice', 'r1'],
    ['alice', 'r2'],
    ['bob', 'r3'],
  ] as const)
    await seedNotification(engine.db, engine.clock, { userId, sourceId });
});

afterEach(() => engine.dispose());

async function stamps(userId: string, sourceId: string): Promise<Stamps> {
  const rows = await engine.db.query(sql<Stamps>`
    SELECT read_at, archived_at, dismissed_at, updated_at
      FROM notifications WHERE id = ${notificationIdOf(userId, sourceId)}`);
  return rows[0]!;
}

function nowIso(): string {
  return new Date(engine.clock.now()).toISOString();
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
  test('opens one notification and leaves the others waiting', async () => {
    const submitted = await engine.submit(markNotificationRead, {
      notificationId: ALICE_R1,
    });
    expect(submitted.applied).toBe(true);
    expect((await stamps('alice', 'r1')).read_at).toBe(nowIso());
    expect((await stamps('alice', 'r2')).read_at).toBeNull();
    expect((await stamps('bob', 'r3')).read_at).toBeNull();
  });

  test('a duplicate upload changes nothing more', async () => {
    const args = { notificationId: ALICE_R1 };
    await engine.submit(markNotificationRead, args, { mutationId: 'same' });
    const first = await stamps('alice', 'r1');
    engine.advance(60_000);
    const again = await engine.submit(markNotificationRead, args, {
      mutationId: 'same',
    });
    expect(again.applied).toBe(true);
    expect(await stamps('alice', 'r1')).toEqual(first);
  });

  test('refuses a notification that is not there, or is another persons', async () => {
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
    expect((await stamps('alice', 'r1')).read_at).toBeNull();
  });
});

describe('markAllNotificationsRead', () => {
  test('opens only what is waiting in the actors own inbox', async () => {
    await engine.submit(archiveNotification, {
      notificationId: notificationIdOf('alice', 'r2'),
    });
    const archived = await stamps('alice', 'r2');
    engine.advance(1_000);
    await engine.submit(markAllNotificationsRead, {});
    expect((await stamps('alice', 'r1')).read_at).toBe(nowIso());
    expect(await stamps('alice', 'r2')).toEqual(archived);
    expect((await stamps('bob', 'r3')).read_at).toBeNull();
  });

  test('leaves an item opened earlier with its first opening time', async () => {
    await engine.submit(markNotificationRead, { notificationId: ALICE_R1 });
    const opened = (await stamps('alice', 'r1')).read_at;
    engine.advance(5_000);
    await engine.submit(markAllNotificationsRead, {});
    expect((await stamps('alice', 'r1')).read_at).toBe(opened);
  });

  test('skips dismissed and inactive items', async () => {
    await engine.submit(dismissNotification, {
      notificationId: notificationIdOf('alice', 'r2'),
    });
    await engine.db.run(
      sql`UPDATE notifications SET active = FALSE WHERE id = ${ALICE_R1}`
    );
    const dismissed = await stamps('alice', 'r2');
    await engine.submit(markAllNotificationsRead, {});
    expect(await stamps('alice', 'r2')).toEqual(dismissed);
    expect((await stamps('alice', 'r1')).read_at).toBeNull();
  });
});

describe('archiveNotification', () => {
  test('sets the item aside, opened, in the archived inbox only', async () => {
    await engine.submit(archiveNotification, { notificationId: ALICE_R1 });
    const archived = await stamps('alice', 'r1');
    expect(archived.archived_at).toBe(nowIso());
    expect(archived.read_at).toBe(nowIso());
    const all = await engine.db.query(inboxListSql('alice', 'all'));
    const kept = await engine.db.query(inboxListSql('alice', 'archived'));
    expect(all.map((row) => row.id)).not.toContain(ALICE_R1);
    expect(kept.map((row) => row.id)).toEqual([ALICE_R1]);
  });

  test('keeps the time the item was first opened', async () => {
    await engine.submit(markNotificationRead, { notificationId: ALICE_R1 });
    const opened = (await stamps('alice', 'r1')).read_at;
    engine.advance(5_000);
    await engine.submit(archiveNotification, { notificationId: ALICE_R1 });
    expect((await stamps('alice', 'r1')).read_at).toBe(opened);
  });

  test('refuses a notification that is not there', async () => {
    const missing = await engine.submit(archiveNotification, {
      notificationId: 'friends:friend-request:none:alice',
    });
    expect(missing.refused?.code).toBe('NOTIFICATIONS_NOT_FOUND');
  });
});

describe('dismissNotification', () => {
  test('removes the item from every inbox list', async () => {
    await engine.submit(dismissNotification, { notificationId: ALICE_R1 });
    const dismissed = await stamps('alice', 'r1');
    expect(dismissed.dismissed_at).toBe(nowIso());
    expect(dismissed.read_at).toBe(nowIso());
    for (const filter of ['all', 'action_required', 'archived'] as const) {
      const rows = await engine.db.query(inboxListSql('alice', filter));
      expect(rows.map((row) => row.id)).not.toContain(ALICE_R1);
    }
  });

  test('refuses a notification that is not there, or is another persons', async () => {
    const foreign = await engine.submit(
      dismissNotification,
      { notificationId: ALICE_R1 },
      { actorId: 'bob' }
    );
    expect(foreign.refused?.code).toBe('NOTIFICATIONS_NOT_FOUND');
    expect((await stamps('alice', 'r1')).dismissed_at).toBeNull();
  });
});
