import { expect, test } from 'bun:test';
import type {
  LayoutShiftViolation,
  LayoutStabilityReading,
} from '@pkgs/layout-stability-shared-ts/layout-stability';
import { reportLayoutStability } from '@pkgs/observability-root-client-ts/layout-stability-telemetry';

function report(
  reading: LayoutStabilityReading,
  shifts: readonly LayoutShiftViolation[]
): readonly unknown[] {
  const emitted: unknown[] = [];
  reportLayoutStability({
    monitor: {
      read: () => reading,
      subscribe: (listener) => shifts.forEach(listener),
    },
    now: () => 1_000,
    createId: () => 'id-1',
    record: (observation) => emitted.push(observation),
  });
  return emitted;
}

const measured: LayoutStabilityReading = {
  status: 'measured',
  documentId: 'x',
  cumulative: 0,
  shifts: 0,
  violations: [],
};

test('a still page reports nothing', () => {
  expect(report(measured, [])).toEqual([]);
});

test('a browser that cannot measure says so instead of reporting zero', () => {
  expect(
    report({ status: 'unmeasured', documentId: 'x', reason: 'webkit' }, [])
  ).toEqual([{ status: 'unmeasured', reason: 'webkit' }]);
});

test('every shift is reported with its exact value and without ids from the page', () => {
  const rect = { x: 0, y: 0, width: 1, height: 1 };
  const [event] = report(measured, [
    {
      value: 0.00000123,
      atMs: 5,
      url: 'https://x.test/space/private-code',
      state: 'screen space',
      trigger: null,
      sources: [
        {
          element: 'div > button[Button]#friend-private-person',
          previous: rect,
          current: rect,
        },
      ],
    },
  ]);
  expect(event).toMatchObject({
    status: 'shifted',
    value: 0.00000123,
    element: 'div > button[Button]',
  });
  expect(JSON.stringify(event)).not.toContain('private');
});
