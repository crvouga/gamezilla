import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { ServiceRecorder } from '@pkgs/observability-root-shared-ts/experience-metrics';
import type { WriteCaptureSnapshot } from '@pkgs/sync-engine-shared-ts/write-capture';

/** The inbox every notice the app owes a person is written to. */
const NOTICES_TABLE = 'notifications';

/**
 * How many notices one committed delivery handed to people: the inbox rows
 * it left showing. A notice taken back (made inactive) is not one sent.
 */
export function deliveredNoticeCount(capture: WriteCaptureSnapshot): number {
  const rows = capture.images[NOTICES_TABLE] ?? [];
  return rows.filter((row) => row['active'] === true || row['active'] === 1)
    .length;
}

/**
 * What the outbox drain owes people in the background, judged where the drain
 * decides it: how long claimed work waited once ready, whether each delivery
 * it finished got there, and how long each notice took from falling due.
 */
export function outboxServiceTargets(service: ServiceRecorder, clock: Clock) {
  return {
    claimed(eligibleAtMs: readonly number[]): void {
      const now = clock.now();
      for (const readyAt of eligibleAtMs)
        service.record('queued-work', Math.max(0, now - readyAt));
    },
    /** Every delivery the drain finished: delivered, or given up for good. */
    finished(result: {
      readonly processed: number;
      readonly exhausted: number;
    }): void {
      for (let i = 0; i < result.processed; i++)
        service.record('delivery-attempt', true);
      for (let i = 0; i < result.exhausted; i++)
        service.record('delivery-attempt', false);
    },
    noticesDelivered(
      dueAtMs: number | null,
      capture: WriteCaptureSnapshot
    ): void {
      const count = deliveredNoticeCount(capture);
      const waited =
        dueAtMs === null ? null : Math.max(0, clock.now() - dueAtMs);
      for (let i = 0; i < count; i++) service.record('notice', waited);
    },
  };
}

export type OutboxServiceTargets = ReturnType<typeof outboxServiceTargets>;
