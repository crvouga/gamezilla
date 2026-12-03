import type { RoomActor } from '@pkgs/room-root-shared-ts/types';

export type AttributionHit = {
  readonly actor: RoomActor;
  readonly seq: number;
  readonly ts: number;
};

export function deriveAttribution(
  lines: readonly {
    readonly seq: number;
    readonly ts: number;
    readonly actor: RoomActor | null;
    readonly targetKeys?: readonly string[];
  }[]
): ReadonlyMap<string, AttributionHit> {
  const map = new Map<string, AttributionHit>();
  for (const line of lines) {
    if (line.actor === null) continue;
    const keys = line.targetKeys;
    if (keys === undefined || keys.length === 0) continue;
    const hit: AttributionHit = {
      actor: line.actor,
      seq: line.seq,
      ts: line.ts,
    };
    for (const key of keys) {
      map.set(key, hit);
    }
  }
  return map;
}
