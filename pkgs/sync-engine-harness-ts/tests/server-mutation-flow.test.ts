import { afterEach, expect, test } from 'bun:test';
import {
  changePlan,
  startCheckout,
  subscriptionSummary,
} from '@pkgs/sync-engine-harness-ts/operation-contracts';
import type { OperationWorld } from '@pkgs/sync-engine-harness-ts/operation-world';
import { openOperationWorld } from '@pkgs/sync-engine-harness-ts/operation-world';
import type { WorldClient } from '@pkgs/sync-engine-harness-ts/result-world';
import type { OperationOutcome } from '@pkgs/sync-engine-results-shared-ts/operation-outcome';
import type {
  AnyServerMutation,
  MutationResult,
} from '@pkgs/sync-engine-shared-ts/mutations-types';

let ops: OperationWorld | undefined;

afterEach(async () => {
  await ops?.dispose();
  ops = undefined;
});

function watchOutcome<D extends AnyServerMutation>(
  client: WorldClient,
  def: D
) {
  const watch = client.engine.openOperation(def);
  const history: (OperationOutcome<MutationResult<D>> | null | undefined)[] =
    [];
  const stop = watch.subscribe(() => history.push(watch.getSnapshot()));
  return {
    current: () => watch.getSnapshot(),
    history: () => history,
    stop,
  };
}

test('a server-only mutation is accepted before it runs and completes with a typed result', async () => {
  ops = await openOperationWorld();
  const alice = await ops.world.openClient({ actorId: 'alice' });
  const outcome = watchOutcome(alice, changePlan);
  const submitted = await alice.mutate(changePlan, { planId: 'pro' });
  expect(submitted.ok).toBe(true);
  await alice.settle();
  expect(outcome.current()).toEqual({ phase: 'accepted', executing: false });
  expect(ops.provider.effectCount('changePlan')).toBe(0);
  await ops.run();
  expect(outcome.current()).toEqual({
    phase: 'succeeded',
    result: { planId: 'pro', version: 1 },
  });
  expect(ops.provider.effectCount('changePlan')).toBe(1);
  outcome.stop();
});

test('a checkout operation yields an expiring action and never repeats the effect when observed again', async () => {
  ops = await openOperationWorld();
  const alice = await ops.world.openClient({ actorId: 'alice' });
  const outcome = watchOutcome(alice, startCheckout);
  await alice.mutate(startCheckout, { planId: 'pro' });
  await alice.settle();
  await ops.run();
  const first = outcome.current();
  expect(first?.phase).toBe('needs_action');
  if (first?.phase !== 'needs_action') return;
  expect(first.result).toEqual({ sessionId: 'cs_alice_pro' });
  expect(first.action.url).toContain('https://pay.example/alice/pro/');
  ops.world.time.clock.advance(16 * 60_000);
  await alice.settle();
  expect(outcome.current()?.phase).toBe('expired');
  expect(ops.provider.effectCount('startCheckout')).toBe(1);
  outcome.stop();
});

test('a third-party read uses the shared query state and shares one provider read across devices', async () => {
  ops = await openOperationWorld();
  const phone = await ops.world.openClient({
    actorId: 'alice',
    deviceId: 'phone',
  });
  const laptop = await ops.world.openClient({
    actorId: 'alice',
    deviceId: 'laptop',
  });
  const onPhone = phone.observe(subscriptionSummary, {});
  const onLaptop = laptop.observe(subscriptionSummary, {});
  await phone.settle();
  await laptop.settle();
  const state = onPhone.state();
  expect(state.availability).toBe('available');
  if (state.availability !== 'available') return;
  expect(state.value).toEqual({ planId: 'free', version: 0 });
  expect(state.freshness.sourceAsOfMs).not.toBeNull();
  expect(onLaptop.state().availability).toBe('available');
  expect(ops.provider.readCount()).toBe(1);
});
