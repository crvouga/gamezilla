import { afterEach, expect, test } from 'bun:test';
import {
  changePlan,
  startCheckout,
} from '@pkgs/sync-engine-harness-ts/operation-contracts';
import {
  claimDueOperations,
  finishOperation,
} from '@pkgs/sync-engine-server-ts/operation-store';
import { present } from './operation-world-fixture';
import {
  open,
  operationCount,
  phaseOf,
  worlds,
} from './server-mutation-recovery-fixture';

afterEach(worlds.disposeAll);

const SECOND = 1000;
const HOUR = 60 * 60 * SECOND;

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
