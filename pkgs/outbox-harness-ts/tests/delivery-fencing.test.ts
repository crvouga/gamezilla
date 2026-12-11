import { expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  type ClaimRow,
  leaseDueDeliveries,
  lockDeliveryClaim,
  markDeliveryProcessed,
  OUTBOX_DELIVERY_LEASE_MS,
  releaseLeases,
} from '@pkgs/outbox-shared-ts/delivery-claim';
import { rescheduleConflict } from '@pkgs/outbox-shared-ts/reschedule-conflict';
import { syncOutboxSubscriptions } from '@pkgs/outbox-shared-ts/subscriptions';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { openDueWork } from './due-work-fixture';

type Harness = Awaited<ReturnType<typeof openDueWork>>;

async function openWithDelivery(): Promise<Harness> {
  const h = await openDueWork();
  h.register(['ping-worker']);
  await syncOutboxSubscriptions(h.db, {
    clock: h.deps.clock,
    registry: h.registry,
  });
  await h.append({ id: 'first' });
  return h;
}

async function lease(h: Harness): Promise<ClaimRow> {
  const claims = await leaseDueDeliveries(h.db, {
    clock: h.deps.clock,
    limit: 10,
    consumerIds: ['ping-worker'],
  });
  return present(claims[0], 'leased claim');
}

function nowIso(h: Harness): string {
  return new Date(h.deps.clock.now()).toISOString();
}

async function locks(h: Harness, claim: ClaimRow): Promise<boolean> {
  return h.db.transaction((tx) => lockDeliveryClaim(tx, claim, nowIso(h)));
}

async function heldBy(h: Harness): Promise<string | null> {
  const rows = await h.db.query(
    sql<{
      claimed_until: string | null;
    }>`SELECT claimed_until FROM outbox_deliveries`
  );
  return present(rows[0], 'delivery row').claimed_until;
}

async function withTakeover(
  run: (h: Harness, stale: ClaimRow, fresh: ClaimRow) => Promise<void>
): Promise<void> {
  const h = await openWithDelivery();
  try {
    const stale = await lease(h);
    h.advance(OUTBOX_DELIVERY_LEASE_MS);
    const fresh = await lease(h);
    expect(fresh.claimed_until).not.toBe(stale.claimed_until);
    await run(h, stale, fresh);
  } finally {
    await h.db.disconnect();
  }
}

test('a stalled drainer whose lease was taken over cannot lock the delivery', async () => {
  await withTakeover(async (h, stale, fresh) => {
    expect(await locks(h, stale)).toBe(false);
    expect(await locks(h, fresh)).toBe(true);
  });
});

test('a stalled drainer whose lease was taken over cannot reschedule the delivery', async () => {
  await withTakeover(async (h, stale, fresh) => {
    const conflict = Object.assign(new Error('could not serialize access'), {
      code: '40001',
    });
    await rescheduleConflict(h.deps, stale, conflict);
    expect(await heldBy(h)).toBe(fresh.claimed_until);
    expect(await locks(h, fresh)).toBe(true);
  });
});

test('a stalled drainer whose lease was taken over cannot release it', async () => {
  await withTakeover(async (h, stale, fresh) => {
    await releaseLeases(h.db, [stale]);
    expect(await heldBy(h)).toBe(fresh.claimed_until);
  });
});

test('a delivery leased again after it was processed is never locked to run twice', async () => {
  const h = await openWithDelivery();
  try {
    const claim = await lease(h);
    await h.db.transaction(async (tx) => {
      expect(await lockDeliveryClaim(tx, claim, nowIso(h))).toBe(true);
      await markDeliveryProcessed(tx, claim, h.deps.clock);
    });
    const relet = new Date(
      h.deps.clock.now() + OUTBOX_DELIVERY_LEASE_MS
    ).toISOString();
    await h.db.run(sql`UPDATE outbox_deliveries SET claimed_until = ${relet}`);
    expect(await locks(h, { ...claim, claimed_until: relet })).toBe(false);
  } finally {
    await h.db.disconnect();
  }
});

test('a delivery leased again before its retry is due is not locked early', async () => {
  const h = await openWithDelivery();
  try {
    const claim = await lease(h);
    const retryAt = new Date(h.deps.clock.now() + 1_000).toISOString();
    await h.db.run(sql`UPDATE outbox_deliveries SET available_at = ${retryAt}`);
    expect(await locks(h, claim)).toBe(false);
    h.advance(1_000);
    expect(await locks(h, claim)).toBe(true);
  } finally {
    await h.db.disconnect();
  }
});
