import { describe, expect, test } from 'bun:test';
import {
  createExperienceRecorder,
  createServiceRecorder,
  EXPERIENCE_TARGET_METRIC,
  EXPERIENCE_TARGETS,
  judge,
  SERVICE_TARGET_METRIC,
  SERVICE_TARGETS,
} from '@pkgs/observability-root-shared-ts/experience-metrics';
import { SERIES_BUDGET } from '@pkgs/observability-root-shared-ts/metric-contract';

type Count = Readonly<Record<string, string>>;

function sink() {
  const counts: Count[] = [];
  return {
    counts,
    metric: (_value: number, dimensions: Count) => {
      counts.push(dimensions);
      return true;
    },
  };
}

function virtualTimers() {
  let now = 0;
  let next = 0;
  const due = new Map<number, { at: number; run: () => void }>();
  return {
    now: () => now,
    timers: {
      setTimeout: (run: () => void, ms: number) => {
        next += 1;
        due.set(next, { at: now + ms, run });
        return next;
      },
      clearTimeout: (handle: unknown) => {
        if (typeof handle === 'number') due.delete(handle);
      },
    },
    advance(ms: number) {
      now += ms;
      for (const [id, timer] of [...due])
        if (timer.at <= now) {
          due.delete(id);
          timer.run();
        }
    },
  };
}

const outcomes = (counts: readonly Count[]) =>
  counts.map((c) => `${c['app.experience.target']}:${c['app.outcome']}`);

describe('judging one value', () => {
  test('at the limit is good, past it bad, unmeasured unknown', () => {
    const target = { limit: 100, unit: 'ms' as const };
    expect(judge(target, 100)).toBe('good');
    expect(judge(target, 101)).toBe('bad');
    expect(judge(target, null)).toBe('unknown');
    expect(judge(target, Number.NaN)).toBe('unknown');
    expect(judge({ limit: 0, unit: 'outcome' }, false)).toBe('bad');
  });
});

describe('the device recorder', () => {
  test('counts one outcome per target of the stage', () => {
    const { counts, metric } = sink();
    const clock = virtualTimers();
    const recorder = createExperienceRecorder({
      os: 'desktop',
      now: clock.now,
      metric,
    });
    recorder.record('screen-open', 150);
    expect(outcomes(counts)).toEqual([
      'screen-open-fast:bad',
      'screen-open-tail:good',
    ]);
    expect(counts.every((c) => c['app.platform'] === 'desktop')).toBe(true);
  });
});

describe('the device recorder timing', () => {
  test('an operation that never finishes is bad at its longest limit, once', () => {
    const { counts, metric } = sink();
    const clock = virtualTimers();
    const recorder = createExperienceRecorder({
      os: 'ios',
      now: clock.now,
      timers: clock.timers,
      metric,
    });
    const finish = recorder.begin('cold-launch');
    clock.advance(3_001);
    finish(true);
    expect(outcomes(counts)).toEqual([
      'cold-launch-fast:bad',
      'cold-launch-tail:bad',
    ]);
  });

  test('a finished operation is judged by its elapsed time', () => {
    const { counts, metric } = sink();
    const clock = virtualTimers();
    const recorder = createExperienceRecorder({
      os: 'android',
      now: clock.now,
      timers: clock.timers,
      metric,
    });
    const finish = recorder.begin('relaunch');
    clock.advance(900);
    finish(true);
    clock.advance(5_000);
    expect(outcomes(counts)).toEqual([
      'relaunch-fast:bad',
      'relaunch-tail:good',
    ]);
  });

  test('releasing the recorder fails what is still open and records nothing more', () => {
    const { counts, metric } = sink();
    const clock = virtualTimers();
    const recorder = createExperienceRecorder({
      os: 'desktop',
      now: clock.now,
      metric,
    });
    recorder.begin('next-puzzle');
    recorder.dispose();
    recorder.record('input', 10);
    expect(outcomes(counts)).toEqual(['next-puzzle-ready:bad']);
  });
});

describe('the server recorder', () => {
  test('judges outcomes and durations against their targets', () => {
    const { counts, metric } = sink();
    const recorder = createServiceRecorder(metric);
    recorder.record('notice', 61_000);
    recorder.record('change-reconciled', true);
    expect(
      counts.map((c) => `${c['app.service.target']}:${c['app.outcome']}`)
    ).toEqual(['notice-delivered:bad', 'change-kept-exactly:good']);
  });
});

test('both metrics stay inside the series budget with unique target ids', () => {
  for (const contract of [EXPERIENCE_TARGET_METRIC, SERVICE_TARGET_METRIC]) {
    const series = Object.values(contract.dimensions).reduce(
      (total, values) => total * values.length,
      1
    );
    expect(series).toBeLessThanOrEqual(SERIES_BUDGET);
  }
  for (const targets of [EXPERIENCE_TARGETS, SERVICE_TARGETS])
    expect(new Set(targets.map((t) => t.id)).size).toBe(targets.length);
});
