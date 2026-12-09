import { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import { OUTBOX_EVENTS_TABLE } from '@pkgs/outbox-shared-ts/tables';
import type { WriteCaptureSnapshot } from '@pkgs/sync-engine-shared-ts/write-capture';

export type OutboxScopeFilter = {
  readonly consumers?: OutboxConsumerRegistry;
  readonly nowMs?: number;
};

function isDueForegroundEvent(
  row: Readonly<Record<string, unknown>>,
  type: string,
  filter: OutboxScopeFilter | undefined
): boolean {
  if (filter === undefined) return true;
  if (
    filter.consumers !== undefined &&
    filter.consumers.consumersForType(type).length === 0
  )
    return false;
  if (filter.nowMs === undefined) return true;
  const availableAt = row['available_at'];
  if (typeof availableAt !== 'string') return true;
  const dueMs = Date.parse(availableAt);
  return !Number.isFinite(dueMs) || dueMs <= filter.nowMs;
}

export function capturedOutboxScope(
  captures: readonly WriteCaptureSnapshot[],
  filter?: OutboxScopeFilter | number
) {
  const resolvedFilter =
    typeof filter === 'number' ? { nowMs: filter } : filter;
  const ids = new Set<string>();
  const types = new Set<string>();
  for (const capture of captures) {
    const images = capture.images[OUTBOX_EVENTS_TABLE] ?? [];
    for (const id of capture.ids[OUTBOX_EVENTS_TABLE] ?? []) {
      const row = images.find((candidate) => candidate['id'] === id);
      const type = row?.['type'];
      if (row === undefined || typeof type !== 'string')
        return {
          eventIds: [
            ...new Set(
              captures.flatMap((part) => part.ids[OUTBOX_EVENTS_TABLE] ?? [])
            ),
          ],
        };
      if (!isDueForegroundEvent(row, type, resolvedFilter)) continue;
      ids.add(id);
      types.add(type);
    }
  }
  return { eventIds: [...ids], eventTypes: [...types] };
}

export function consumersForEvents(
  registry: OutboxConsumerRegistry,
  types: ReadonlySet<string>
): OutboxConsumerRegistry {
  const scoped = new OutboxConsumerRegistry();
  for (const type of types) scoped.registerAll(registry.consumersForType(type));
  return scoped;
}

export function extendEventTypes(
  known: ReadonlySet<string> | undefined,
  captured: readonly string[] | undefined
): Set<string> | undefined {
  return known === undefined || captured === undefined
    ? undefined
    : new Set([...known, ...captured]);
}
