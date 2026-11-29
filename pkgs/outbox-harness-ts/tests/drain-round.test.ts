import { expect, test } from 'bun:test';
import {
  OUTBOX_DRAIN_ROUND_LEASE_MS,
  runOutboxDrainRound,
} from '@pkgs/outbox-shared-ts/drain-round';
import { openDueWork } from './due-work-fixture';

function deferred() {
  let release = (): void => undefined;
  const done = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { done, release };
}

// regression: outbox-drain-rounds-overlap
test('a scheduled round that starts while another is running skips without draining', async () => {
  const h = await openDueWork();
  try {
    const rounds: string[] = [];
    const first = await runOutboxDrainRound(h.deps, async () => {
      rounds.push('first');
      const overlapping = await runOutboxDrainRound(h.deps, async () => {
        rounds.push('overlapping');
        return 1;
      });
      expect(overlapping).toEqual({ ran: false });
      return 2;
    });
    expect(first).toEqual({ ran: true, value: 2 });
    const next = await runOutboxDrainRound(h.deps, async () => {
      rounds.push('next');
      return 3;
    });
    expect(next).toEqual({ ran: true, value: 3 });
    expect(rounds).toEqual(['first', 'next']);
  } finally {
    await h.db.disconnect();
  }
});

test('a failed round releases the schedule and still reports its failure', async () => {
  const h = await openDueWork();
  try {
    await expect(
      runOutboxDrainRound(h.deps, async () => {
        throw new Error('drain failed');
      })
    ).rejects.toThrow('drain failed');
    expect(await runOutboxDrainRound(h.deps, async () => 1)).toEqual({
      ran: true,
      value: 1,
    });
  } finally {
    await h.db.disconnect();
  }
});

test('a crashed round holds the schedule only until its lease expires', async () => {
  const h = await openDueWork();
  try {
    const started = deferred();
    const stuck = deferred();
    const crashed = runOutboxDrainRound(h.deps, () => {
      started.release();
      return stuck.done;
    });
    await started.done;
    h.advance(OUTBOX_DRAIN_ROUND_LEASE_MS - 1);
    expect(await runOutboxDrainRound(h.deps, async () => 1)).toEqual({
      ran: false,
    });
    h.advance(1);
    const tookOver = deferred();
    const takeover = deferred();
    const successor = runOutboxDrainRound(h.deps, async () => {
      tookOver.release();
      await takeover.done;
      return 2;
    });
    await tookOver.done;
    // The expired holder finishing must not free the successor's schedule.
    stuck.release();
    expect(await crashed).toEqual({ ran: true, value: undefined });
    expect(await runOutboxDrainRound(h.deps, async () => 3)).toEqual({
      ran: false,
    });
    takeover.release();
    expect(await successor).toEqual({ ran: true, value: 2 });
    expect(await runOutboxDrainRound(h.deps, async () => 4)).toEqual({
      ran: true,
      value: 4,
    });
  } finally {
    await h.db.disconnect();
  }
});
