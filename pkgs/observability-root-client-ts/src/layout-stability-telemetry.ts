import type { LayoutStabilityMonitor } from '@pkgs/layout-stability-shared-ts/layout-stability';
import { recordLayoutObservation } from '@pkgs/observability-root-shared-ts/layout-stability-event';

const TEST_ID = /#\S*/g;

export function reportLayoutStability(args: {
  readonly monitor: LayoutStabilityMonitor;
  readonly now: () => number;
  readonly createId: () => string;
  readonly record?: typeof recordLayoutObservation;
}): void {
  const record = args.record ?? recordLayoutObservation;
  const reading = args.monitor.read();
  if (reading.status === 'unmeasured')
    record(
      { status: 'unmeasured', reason: reading.reason },
      args.createId(),
      args.now
    );
  args.monitor.subscribe((shift) =>
    record(
      {
        status: 'shifted',
        value: shift.value,
        element: (shift.sources[0]?.element ?? 'unknown').replace(TEST_ID, ''),
        state: shift.state,
        trigger: shift.trigger ?? 'none',
      },
      args.createId(),
      args.now
    )
  );
}
