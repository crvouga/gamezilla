import { afterEach, expect, test } from 'bun:test';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { setNote } from '@pkgs/sync-engine-harness-ts/mutations';
import {
  changePlan,
  provisionWorkspace,
  startCheckout,
  subscriptionSummary,
} from '@pkgs/sync-engine-harness-ts/operation-contracts';
import type { OperationWorld } from '@pkgs/sync-engine-harness-ts/operation-world';
import { notesTotal } from '@pkgs/sync-engine-harness-ts/result-queries';
import type { WorldClient } from '@pkgs/sync-engine-harness-ts/result-world';
import type { OperationOutcome } from '@pkgs/sync-engine-results-shared-ts/operation-outcome';
import {
  claimDueOperations,
  finishOperation,
  pruneOperations,
} from '@pkgs/sync-engine-server-ts/operation-store';
import type {
  AnyServerMutation,
  MutationResult,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import { createWorldTracker, present } from './operation-world-fixture';

const worlds = createWorldTracker();

afterEach(worlds.disposeAll);

const SECOND = 1000;
const HOUR = 60 * 60 * SECOND;

async function open(
  options: Parameters<ReturnType<typeof createWorldTracker>['open']>[0] = {}
): Promise<OperationWorld> {
  return worlds.open(options);
}

function phaseOf<D extends AnyServerMutation>(
  client: WorldClient,
  def: D
): () => OperationOutcome<MutationResult<D>> | null | undefined {
  const watch = client.engine.openOperation(def);
  watch.subscribe(() => undefined);
  return () => watch.getSnapshot();
}

async function operationCount(world: OperationWorld): Promise<number> {
  const rows = await world.world.server.db.query(
    sql<{ n: number }>`SELECT COUNT(*) AS n FROM sync_engine_operations`
  );
  return Number(rows[0]?.n ?? 0);
}

test('a response lost after server acceptance is recovered by a resend that creates one operation', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  const outcome = phaseOf(alice, changePlan);
  alice.link.loseResponses();
  await alice.mutate(changePlan, { planId: 'pro' });
  await alice.settle();
  expect(outcome()?.phase).toBe('queued');
  expect(await operationCount(w)).toBe(1);
  alice.link.online();
  w.world.time.clock.advance(60 * SECOND);
  await alice.settle();
  expect(outcome()?.phase).toBe('accepted');
  expect(await operationCount(w)).toBe(1);
  await w.run();
  expect(outcome()).toEqual({
    phase: 'succeeded',
    result: { planId: 'pro', version: 1 },
  });
  expect(w.provider.effectCount('changePlan')).toBe(1);
});

test('two workers racing for one operation produce one provider effect', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  await alice.mutate(changePlan, { planId: 'pro' });
  await alice.settle();
  const second = w.restartWorker('worker-2');
  const first = w.restartWorker('worker-1');
  const [a, b] = await Promise.all([first.runDue(), second.runDue()]);
  expect(a.processed + b.processed).toBe(1);
  expect(w.provider.effectCount('changePlan')).toBe(1);
});

test('an overlapping attempt after lease expiry cannot overwrite the completed outcome', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  const outcome = phaseOf(alice, changePlan);
  await alice.mutate(changePlan, { planId: 'pro' });
  await alice.settle();
  const db = w.world.server.db;
  const stale = await claimDueOperations(db, {
    nowMs: w.world.time.clock.now(),
    token: 'stale-worker',
    leaseMs: 60 * SECOND,
    limit: 1,
  });
  expect(stale).toHaveLength(1);
  w.world.time.clock.advance(61 * SECOND);
  await w.run();
  const lateWrite = await finishOperation(
    db,
    {
      mutationId: present(stale[0], 'stale operation').mutation_id,
      token: 'stale-worker',
      nowMs: w.world.time.clock.now(),
    },
    { kind: 'rejected', code: 'LATE', message: 'late' }
  );
  expect(lateWrite).toBe(false);
  await alice.settle();
  expect(outcome()?.phase).toBe('succeeded');
  expect(w.provider.effectCount('changePlan')).toBe(1);
});

test('provider success followed by a lost response is reconciled without repeating the effect', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  const outcome = phaseOf(alice, changePlan);
  w.provider.script('changePlan', 'lose_response');
  await alice.mutate(changePlan, { planId: 'pro' });
  await alice.settle();
  await w.run();
  expect(outcome()?.phase).toBe('retrying');
  expect(w.provider.effectCount('changePlan')).toBe(1);
  w.world.time.clock.advance(2 * SECOND);
  await w.run();
  expect(outcome()).toEqual({
    phase: 'succeeded',
    result: { planId: 'pro', version: 1 },
  });
  expect(w.provider.effectCount('changePlan')).toBe(1);
});

test('an unknown outcome past the provider idempotency window is left unresolved, never repeated', async () => {
  const w = await open({ idempotencyRetentionMs: HOUR });
  const alice = await w.world.openClient({ actorId: 'alice' });
  const outcome = phaseOf(alice, startCheckout);
  w.provider.script('startCheckout', 'lose_response');
  await alice.mutate(startCheckout, { planId: 'pro' });
  await alice.settle();
  await w.run();
  expect(outcome()?.phase).toBe('retrying');
  w.world.time.clock.advance(2 * HOUR);
  await w.run();
  expect(outcome()).toEqual({
    phase: 'unresolved',
    reason: 'idempotency_window_expired',
  });
  expect(w.provider.effectCount('startCheckout')).toBe(1);
});

test('repeated unknown outcomes stop as unresolved after bounded attempts', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  const outcome = phaseOf(alice, changePlan);
  w.provider.script(
    'changePlan',
    ...Array.from({ length: 12 }, () => 'drop_request' as const)
  );
  await alice.mutate(changePlan, { planId: 'pro' });
  await alice.settle();
  for (let round = 0; round < 10; round += 1) {
    await w.run();
    w.world.time.clock.advance(10 * 60 * SECOND);
  }
  expect(outcome()).toEqual({ phase: 'unresolved', reason: 'unknown_outcome' });
  expect(w.provider.effectCount('changePlan')).toBe(0);
});

test('a rate limit is retried only after the provider asked for', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  const outcome = phaseOf(alice, changePlan);
  w.provider.script('changePlan', 'rate_limit');
  await alice.mutate(changePlan, { planId: 'pro' });
  await alice.settle();
  await w.run();
  const waiting = outcome();
  expect(waiting?.phase).toBe('retrying');
  if (waiting?.phase !== 'retrying') return;
  expect(waiting.reason).toBe('rate_limited');
  expect(await w.run()).toBe(0);
  w.world.time.clock.advance(2 * SECOND);
  await w.run();
  expect(outcome()?.phase).toBe('succeeded');
  expect(w.provider.effectCount('changePlan')).toBe(1);
});

test('a provider refusal is a definitive rejection that is never retried', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  const outcome = phaseOf(alice, changePlan);
  w.provider.script('changePlan', 'reject');
  await alice.mutate(changePlan, { planId: 'pro' });
  await alice.settle();
  await w.run();
  expect(outcome()).toEqual({
    phase: 'rejected',
    code: 'card_declined',
    message: 'The provider refused the request.',
  });
  w.world.time.clock.advance(HOUR);
  expect(await w.run()).toBe(0);
  expect(w.provider.effectCount('changePlan')).toBe(0);
});

test('conflicting changes to one resource run in order while unrelated operations progress', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  w.provider.script('changePlan', 'unavailable');
  await alice.mutate(changePlan, { planId: 'pro' });
  await alice.mutate(changePlan, { planId: 'team' });
  await alice.mutate(startCheckout, { planId: 'pro' });
  await alice.settle();
  await w.run();
  expect(w.provider.effectCount('changePlan')).toBe(0);
  expect(w.provider.effectCount('startCheckout')).toBe(1);
  w.world.time.clock.advance(2 * SECOND);
  await w.runAll();
  expect(w.provider.effectCount('changePlan')).toBe(2);
  expect(w.provider.summaryOf('alice')).toEqual({ planId: 'team', version: 2 });
});

test('two devices changing the same resource are serialized', async () => {
  const w = await open();
  const phone = await w.world.openClient({
    actorId: 'alice',
    deviceId: 'phone',
  });
  const laptop = await w.world.openClient({
    actorId: 'alice',
    deviceId: 'laptop',
  });
  const onPhone = phaseOf(phone, changePlan);
  const onLaptop = phaseOf(laptop, changePlan);
  await phone.mutate(changePlan, { planId: 'pro' });
  await phone.settle();
  await laptop.mutate(changePlan, { planId: 'team' });
  await laptop.settle();
  await w.runAll();
  expect(w.provider.summaryOf('alice')).toEqual({ planId: 'team', version: 2 });
  expect(onPhone()?.phase).toBe('succeeded');
  expect(onLaptop()?.phase).toBe('succeeded');
});

test('a business precondition that changes before execution rejects the operation without an effect', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  const outcome = phaseOf(alice, changePlan);
  await alice.mutate(changePlan, { planId: 'pro' });
  await alice.settle();
  w.policy.suspended.add('alice');
  await w.run();
  expect(outcome()).toEqual({
    phase: 'rejected',
    code: 'account_suspended',
    message: 'Account suspended.',
  });
  expect(w.provider.effectCount('changePlan')).toBe(0);
});

test('an offline request that waited past its expiry is refused, not executed', async () => {
  const w = await open();
  const alice = await w.world.openClient({
    actorId: 'alice',
    startOffline: true,
  });
  const outcome = phaseOf(alice, startCheckout);
  await alice.mutate(startCheckout, { planId: 'pro' });
  await alice.settle();
  w.world.time.clock.advance(3 * 24 * HOUR);
  alice.link.online();
  alice.engine.wakeUploads();
  await alice.settle();
  w.world.time.clock.advance(60 * SECOND);
  await alice.settle();
  await w.run();
  expect(outcome()).toEqual({
    phase: 'rejected',
    code: 'OPERATION_EXPIRED',
    message: 'The request expired before it could be carried out.',
  });
  expect(w.provider.effectCount('startCheckout')).toBe(0);
});

test('a request that must be online is refused offline and never queued', async () => {
  const w = await open();
  const alice = await w.world.openClient({
    actorId: 'alice',
    startOffline: true,
  });
  const outcome = phaseOf(alice, changePlan);
  const result = await alice.mutate(changePlan, { planId: 'pro' });
  expect(result.ok).toBe(false);
  await alice.settle();
  expect(await operationCount(w)).toBe(0);
  expect(outcome()).toBeNull();
});

test('an observed result is readable offline after a client restart without a new effect', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  const before = phaseOf(alice, startCheckout);
  await alice.mutate(startCheckout, { planId: 'pro' });
  await alice.settle();
  await w.run();
  expect(before()?.phase).toBe('needs_action');
  await alice.suspend();
  const reopened = await w.world.openClient({
    actorId: 'alice',
    db: alice.db,
    startOffline: true,
  });
  const outcome = phaseOf(reopened, startCheckout);
  await reopened.settle();
  expect(outcome()?.phase).toBe('needs_action');
  w.world.time.clock.advance(16 * 60 * SECOND);
  await reopened.settle();
  expect(outcome()?.phase).toBe('expired');
  expect(w.provider.effectCount('startCheckout')).toBe(1);
});

test('an unobserved result is rediscovered from the server after a restart without a new effect', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  await alice.mutate(changePlan, { planId: 'pro' });
  await alice.settle();
  await w.run();
  await alice.suspend();
  const reopened = await w.world.openClient({ actorId: 'alice', db: alice.db });
  const outcome = phaseOf(reopened, changePlan);
  await reopened.settle();
  expect(outcome()).toEqual({
    phase: 'succeeded',
    result: { planId: 'pro', version: 1 },
  });
  expect(w.provider.effectCount('changePlan')).toBe(1);
});

test('clearing the cache keeps queued server mutations and still uploads them', async () => {
  const w = await open();
  const alice = await w.world.openClient({
    actorId: 'alice',
    startOffline: true,
  });
  await alice.mutate(startCheckout, { planId: 'pro' });
  await alice.settle();
  await alice.engine.clearLocalData({ reason: 'cache' });
  alice.link.online();
  alice.engine.wakeUploads();
  await alice.settle();
  w.world.time.clock.advance(60 * SECOND);
  await alice.settle();
  expect(await operationCount(w)).toBe(1);
  await w.run();
  expect(w.provider.effectCount('startCheckout')).toBe(1);
});

test('a multi-step operation never repeats a completed step when the whole function is retried', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  const outcome = phaseOf(alice, provisionWorkspace);
  w.provider.script('createSubscription', 'unavailable');
  await alice.mutate(provisionWorkspace, {});
  await alice.settle();
  await w.run();
  expect(w.provider.effectCount('createCustomer')).toBe(1);
  expect(outcome()?.phase).toBe('retrying');
  w.world.time.clock.advance(2 * SECOND);
  await w.run();
  expect(outcome()?.phase).toBe('succeeded');
  expect(w.provider.effectCount('createCustomer')).toBe(1);
  expect(w.provider.effectCount('createSubscription')).toBe(1);
});

test('pruning settled operations keeps the deduplication record so a late resend repeats nothing', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  await alice.mutate(changePlan, { planId: 'pro' });
  await alice.settle();
  await w.run();
  const db = w.world.server.db;
  const [stored] = await db.query(
    sql<{
      mutation_id: string;
      args: string;
    }>`SELECT mutation_id, args FROM sync_engine_operations`
  );
  w.world.time.clock.advance(100 * 24 * HOUR);
  await pruneOperations(db, 90 * 24 * HOUR, w.world.time.clock.now());
  expect(await operationCount(w)).toBe(0);
  const verdicts = await w.world.server.handlers.handleMutations([
    {
      id: present(stored, 'stored operation').mutation_id,
      name: 'changePlan',
      args: present(stored, 'stored operation').args,
      clientId: 'device-alice',
      seq: 1,
      createdAt: new Date(w.world.time.clock.now()).toISOString(),
      originTraceparent: null,
    },
  ]);
  expect(verdicts.verdicts[0]?.status).toBe('applied');
  expect(await operationCount(w)).toBe(0);
  await w.run();
  expect(w.provider.effectCount('changePlan')).toBe(1);
});

test('reusing an operation identity for different arguments is refused', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  await alice.mutate(changePlan, { planId: 'pro' });
  await alice.settle();
  const [stored] = await w.world.server.db.query(
    sql<{ mutation_id: string }>`SELECT mutation_id FROM sync_engine_operations`
  );
  const result = await w.world.server.handlers.handleMutations([
    {
      id: present(stored, 'stored operation').mutation_id,
      name: 'changePlan',
      args: JSON.stringify({ planId: 'team' }),
      clientId: 'device-alice',
      seq: 1,
      createdAt: new Date(w.world.time.clock.now()).toISOString(),
      originTraceparent: null,
    },
  ]);
  expect(result.verdicts[0]).toMatchObject({
    status: 'rejected',
    code: 'OPERATION_IDENTITY_CONFLICT',
  });
  await w.runAll();
  expect(w.provider.effectCount('changePlan')).toBe(1);
  expect(w.provider.summaryOf('alice').planId).toBe('pro');
});

test('a provider outage never blocks ordinary synchronization and cached provider data stays visible', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  const summary = alice.observe(subscriptionSummary, {});
  const total = alice.observe(notesTotal, {});
  await alice.settle();
  expect(summary.state().availability).toBe('available');
  w.provider.script(
    'readSummary',
    ...Array.from({ length: 20 }, () => 'unavailable' as const)
  );
  w.world.time.clock.advance(31 * SECOND);
  await w.world.serverNotify(['user:alice'], ['external:provider']);
  await w.world.push.deliver();
  await alice.settle();
  await alice.mutate(setNote, { id: 'n1', body: 'hello' });
  await alice.settle();
  await w.world.serverNotify(['user:notes-all'], ['notes']);
  await w.world.push.deliver();
  await alice.settle();
  const state = summary.state();
  expect(state.availability).toBe('available');
  if (state.availability === 'available')
    expect(state.value).toEqual({ planId: 'free', version: 0 });
  expect(total.state().availability).toBe('available');
});

test('provider-originated changes reach subscribed clients once, in any order, with duplicates tolerated', async () => {
  const w = await open();
  const phone = await w.world.openClient({
    actorId: 'alice',
    deviceId: 'phone',
  });
  const laptop = await w.world.openClient({
    actorId: 'alice',
    deviceId: 'laptop',
  });
  const onPhone = phone.observe(subscriptionSummary, {});
  const onLaptop = laptop.observe(subscriptionSummary, {});
  await phone.settle();
  await laptop.settle();
  const first = w.provider.changeOutsideApp('alice', 'pro');
  const second = w.provider.changeOutsideApp('alice', 'team');
  expect(await w.receive(second)).toBe('recorded');
  expect(await w.receive(first)).toBe('recorded');
  expect(await w.receive(second)).toBe('duplicate');
  w.world.time.clock.advance(1);
  await w.processEvents();
  for (const watch of [onPhone, onLaptop]) {
    const state = watch.state();
    expect(state.availability).toBe('available');
    if (state.availability === 'available')
      expect(state.value).toEqual({ planId: 'team', version: 2 });
  }
});

test('another actor can never observe an operation and another device never receives its capability', async () => {
  const w = await open();
  const phone = await w.world.openClient({
    actorId: 'alice',
    deviceId: 'phone',
  });
  const laptop = await w.world.openClient({
    actorId: 'alice',
    deviceId: 'laptop',
  });
  const bob = await w.world.openClient({ actorId: 'bob' });
  const submitted = await phone.mutate(startCheckout, { planId: 'pro' });
  if (!submitted.ok) throw new Error('submission refused');
  await phone.settle();
  await w.run();
  const selection = { mutationId: submitted.mutationId };
  const read = (client: WorldClient) => {
    const watch = client.engine.openOperation(startCheckout, selection);
    watch.subscribe(() => undefined);
    return () => watch.getSnapshot();
  };
  const onPhone = read(phone);
  const onLaptop = read(laptop);
  const onBob = read(bob);
  await phone.settle();
  await laptop.settle();
  await bob.settle();
  expect(onPhone()?.phase).toBe('needs_action');
  expect(onLaptop()).toEqual({
    phase: 'succeeded',
    result: { sessionId: 'cs_alice_pro' },
  });
  expect(onBob()).toEqual({ phase: 'unresolved', reason: 'unknown_operation' });
});
