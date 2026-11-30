import type { RoomCommandPayload } from '@pkgs/room-root-shared-ts/types';
import { ROOM_WIRE_KIND, WIRE_VERSION } from '@pkgs/room-root-shared-ts/wire';
export function commandWire(args: {
  readonly id: string;
  readonly ts: number;
  readonly payload: RoomCommandPayload;
}): unknown {
  return {
    v: WIRE_VERSION,
    kind: ROOM_WIRE_KIND.command,
    id: args.id,
    ts: args.ts,
    payload: args.payload,
  };
}
