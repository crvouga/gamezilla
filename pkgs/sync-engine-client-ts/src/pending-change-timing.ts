import { recordExperience } from '@pkgs/observability-root-shared-ts/experience-metrics';

/**
 * Changes that had to wait (made offline, while the app was out of reach, or
 * left unsent by an earlier visit), timed from the moment the device could
 * send them, or from their making if that was later, until the app has them.
 * Once the queue has emptied, new changes go straight out and are not timed
 * here.
 */
export function createPendingChangeTiming(now: () => number) {
  let sendableAt: number | null = null;
  const waiting = new Map<string, number>();
  return {
    /** The device cannot send: offline, or the app out of reach. */
    blocked(): void {
      sendableAt = null;
      waiting.clear();
    },
    /** The device can send again: whatever is queued has waited. */
    sendable(): void {
      sendableAt = now();
    },
    /** These queued changes are about to be sent. */
    sending(
      rows: readonly { readonly id: string; readonly created_at: string }[]
    ): void {
      if (sendableAt === null) return;
      for (const row of rows) {
        if (waiting.has(row.id)) continue;
        const made = Date.parse(row.created_at);
        waiting.set(
          row.id,
          Number.isFinite(made) ? Math.max(sendableAt, made) : sendableAt
        );
      }
    },
    /** The app confirmed (applied or refused) these changes. */
    acknowledged(ids: readonly string[]): void {
      const at = now();
      for (const id of ids) {
        const from = waiting.get(id);
        if (from === undefined) continue;
        waiting.delete(id);
        recordExperience('pending-change', Math.max(0, at - from));
      }
    },
    /** Nothing is queued: the backlog has gone. */
    drained(): void {
      sendableAt = null;
      waiting.clear();
    },
  };
}
