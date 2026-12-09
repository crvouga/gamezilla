import { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import { OUTBOX_EVENTS_TABLE } from '@pkgs/outbox-shared-ts/tables';
import type { WriteCaptureSnapshot } from '@pkgs/sync-engine-shared-ts/write-capture';

function isDeferredEvent(
  image: Readonly<Record<string, unknown>>,
  nowMs: number | undefined
): boolean {
  if (nowMs === undefined) return false;
  const availableAt = image['available_at'];
  if (typeof availableAt !== 'string') return false;
  const availableMs = Date.parse(availableAt);
  return Number.isFinite(availableMs) && availableMs > nowMs;
}

export function capturedOutboxScope(
  captures: readonly WriteCaptureSnapshot[],
  nowMs?: number
) {
  const ids = new Set<string>();
  const types = new Set<string>();
  for (const capture of captures) {
    const images = capture.images[OUTBOX_EVENTS_TABLE] ?? [];
    for (const id of capture.ids[OUTBOX_EVENTS_TABLE] ?? []) {
      const image = images.find((row) => row['id'] === id);
      const type = image?.['type'];
      if (image === undefined || typeof type !== 'string')
        return {
          eventIds: [
            ...new Set(
              captures.flatMap((part) => part.ids[OUTBOX_EVENTS_TABLE] ?? [])
            ),
          ],
        };
      if (isDeferredEvent(image, nowMs)) continue;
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
