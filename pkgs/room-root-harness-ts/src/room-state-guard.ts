import { isPlainRecord } from '@pkgs/message-shared-ts/message';
import type { RoomError, RoomState } from '@pkgs/room-root-shared-ts/types';
import { ROOM_ERROR_TYPE } from '@pkgs/room-root-shared-ts/types';

export type RejectionView = {
  readonly type?: string;
  readonly reason?: string;
};

export function isRoomState(value: unknown): value is RoomState {
  return isPlainRecord(value);
}

export function requireRoomState(value: unknown, what: string): RoomState {
  if (!isRoomState(value)) {
    throw new TypeError(`${what} is not a room state`);
  }
  return value;
}

export function isRejectionView(value: unknown): value is RejectionView {
  if (!isPlainRecord(value)) return false;
  const { type, reason } = value;
  return (
    (type === undefined || typeof type === 'string') &&
    (reason === undefined || typeof reason === 'string')
  );
}

const ROOM_ERROR_TYPE_NAMES: readonly string[] = Object.values(ROOM_ERROR_TYPE);

export function isRoomError(value: unknown): value is RoomError {
  if (!isPlainRecord(value)) return false;
  const type = value['type'];
  return typeof type === 'string' && ROOM_ERROR_TYPE_NAMES.includes(type);
}
