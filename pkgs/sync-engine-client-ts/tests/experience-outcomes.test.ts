import { afterEach, expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import {
  createExperienceRecorder,
  installExperience,
} from '@pkgs/observability-root-shared-ts/experience-metrics';
import { createPendingChangeTiming } from '@pkgs/sync-engine-client-ts/pending-change-timing';
import {
  createReconnectOutcome,
  RECONNECT_GIVE_UP_MS,
} from '@pkgs/sync-engine-client-ts/reconnect-outcome';

let release: (() => void) | undefined;
afterEach(() => release?.());

/** Each counted target as `target:outcome`. */
function recorded(): string[] {
  const counts: string[] = [];
  release = installExperience(
    createExperienceRecorder({
      platform: 'web',
      now: () => 0,
      metric: (_value, dimensions) => {
        counts.push(
          `${dimensions['app.experience.target']}:${dimensions['app.outcome']}`
        );
        return true;
      },
    })
  );
  return counts;
}

test('a connection lost while online counts once: found again, or given up', () => {
  const counts = recorded();
  const { clock, timers } = createHarnessClock();
  const reconnect = createReconnectOutcome({ timers, isOnline: () => true });
  reconnect.lost();
  reconnect.lost();
  clock.advance(3_000);
  reconnect.inStep();
  reconnect.inStep();
  reconnect.lost();
  clock.advance(RECONNECT_GIVE_UP_MS);
  reconnect.inStep();
  expect(counts).toEqual(['reconnect-succeeds:good', 'reconnect-succeeds:bad']);
});

test('a loss while offline, or ending offline or stopped, is not counted', () => {
  const counts = recorded();
  const { clock, timers } = createHarnessClock();
  let online = false;
  const reconnect = createReconnectOutcome({ timers, isOnline: () => online });
  reconnect.lost();
  reconnect.inStep();
  online = true;
  reconnect.lost();
  online = false;
  clock.advance(RECONNECT_GIVE_UP_MS);
  online = true;
  reconnect.lost();
  reconnect.stop();
  clock.advance(RECONNECT_GIVE_UP_MS);
  expect(counts).toEqual([]);
});

test('waiting changes are timed from when the device could send them', () => {
  const counts = recorded();
  let now = Date.parse('2026-01-01T00:00:00.000Z');
  const pending = createPendingChangeTiming(() => now);
  pending.blocked();
  const offlineChange = { id: 'a', created_at: '2026-01-01T00:00:00.000Z' };
  now += 60_000;
  pending.sendable();
  now += 1_000;
  const laterChange = { id: 'b', created_at: new Date(now).toISOString() };
  pending.sending([offlineChange, laterChange]);
  now += 2_000;
  // Two seconds after it was made, though the device could send since earlier.
  pending.acknowledged(['b', 'unknown']);
  now += 9_000;
  // Twelve seconds after the device came back online, not seventy-two.
  pending.acknowledged(['a']);
  expect(counts).toEqual([
    'pending-change-delivered:good',
    'pending-change-delivered:bad',
  ]);
});

test('once the queue empties, changes go straight out untimed', () => {
  const counts = recorded();
  let now = 0;
  const pending = createPendingChangeTiming(() => now);
  pending.sendable();
  pending.drained();
  pending.sending([{ id: 'c', created_at: '1970-01-01T00:00:00.000Z' }]);
  now = 50;
  pending.acknowledged(['c']);
  pending.sendable();
  pending.sending([{ id: 'd', created_at: '1970-01-01T00:00:00.000Z' }]);
  pending.blocked();
  pending.acknowledged(['d']);
  expect(counts).toEqual([]);
});
