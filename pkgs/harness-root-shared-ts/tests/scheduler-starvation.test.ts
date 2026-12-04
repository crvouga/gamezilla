import { describe, expect, test } from 'bun:test';
import { createVirtualClock } from '@pkgs/harness-root-shared-ts/clock';
import { createScheduler } from '@pkgs/harness-root-shared-ts/scheduler';
import { virtualTimeRuntime } from '@pkgs/harness-root-shared-ts/virtual-time-runtime';

describe('starved advances are visible to waiters', () => {
  // regression: scheduler-overdue-task-rewind
  test('an overdue task arriving while sleep drains fires without rewinding time', async () => {
    const start = 1718409935000;
    const clock = createVirtualClock(start);
    const scheduler = createScheduler(clock);
    const firedAt: number[] = [];
    const sleeping = scheduler.sleep(3_600_000);
    function scheduleOverdue(): void {
      scheduler.scheduleAt(1718409601001, () => {
        firedAt.push(clock.now());
      });
    }
    queueMicrotask(scheduleOverdue);
    await sleeping;
    expect(firedAt).toEqual([start]);
    expect(clock.now()).toBe(start + 3_600_000);
    expect(scheduler.pendingTaskCount()).toBe(0);
  });

  test('a quiet simulation never reports a starved advance', async () => {
    const session = await virtualTimeRuntime().open(1);
    try {
      await session.advanceTime(1_000);
      expect(session.scheduler.starvedAdvances()).toBe(0);
    } finally {
      await session.dispose();
    }
  });

  test('the count is monotonic across advances', async () => {
    const session = await virtualTimeRuntime().open(1);
    try {
      const before = session.scheduler.starvedAdvances();
      await session.advanceTime(50);
      const after = session.scheduler.starvedAdvances();
      expect(after).toBeGreaterThanOrEqual(before);
    } finally {
      await session.dispose();
    }
  });

  test('a wall-clock session reports none by construction', async () => {
    const session = await virtualTimeRuntime().open(2);
    try {
      expect(session.scheduler.starvedAdvances()).toBe(0);
    } finally {
      await session.dispose();
    }
  });
});
