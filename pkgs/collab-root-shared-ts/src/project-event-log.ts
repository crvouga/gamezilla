import type { LogEntry, RoomEvent } from '@pkgs/room-root-shared-ts/types';

import type { LogLine, LogLineContext } from './log-line';
import type { EventLogRouter } from './log-router';

export function projectEventLog(
  entries: readonly LogEntry<RoomEvent>[],
  router: EventLogRouter,
  ctx: LogLineContext = {}
): readonly LogLine[] {
  const lines: LogLine[] = [];
  for (const entry of entries) {
    const draft = router.dispatch(undefined, ctx, entry.event, () => null);
    if (draft === null) continue;
    lines.push({
      seq: entry.seq,
      ts: entry.ts ?? 0,
      actor: entry.actor ?? null,
      text: draft.text,
      ...(draft.icon !== undefined ? { icon: draft.icon } : {}),
      ...(draft.targetKeys !== undefined
        ? { targetKeys: draft.targetKeys }
        : {}),
    });
  }
  return lines;
}
