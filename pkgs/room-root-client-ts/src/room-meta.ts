import { createAttrNamespace } from '@pkgs/attribute-shared-ts/attribute';
import { isNamespacedKeyword } from '@pkgs/keyword-shared-ts/keyword';
import type { RoomError } from '@pkgs/room-root-shared-ts/types';
import { ROOM_ERROR_TYPES } from '@pkgs/room-root-shared-ts/types';

export const roomAttrNamespace = createAttrNamespace('room');

const readBoolean = (v: unknown): boolean =>
  typeof v === 'boolean' ? v : false;

function isRoomError(v: unknown): v is RoomError {
  if (typeof v !== 'object' || v === null) return false;
  if (!('type' in v)) return false;
  const t = v.type;
  return isNamespacedKeyword(t) && ROOM_ERROR_TYPES.has(t);
}

const readRoomErrorOrNull = (v: unknown): RoomError | Error | null => {
  if (v === null || v === undefined) return null;
  if (isRoomError(v)) return v;
  if (v instanceof Error) return v;
  return null;
};

type RoomErrorJson = Record<string, unknown>;

const isRoomErrorJson = (v: unknown): v is RoomErrorJson =>
  typeof v === 'object' && v !== null;

const readRoomErrorOrNullJson = (v: unknown): RoomErrorJson | null => {
  const error = readRoomErrorOrNull(v);
  return isRoomErrorJson(error) ? error : null;
};

export const RoomMetaAttr = {
  /** This transport has received a complete welcome since the last cache reset. */
  hasSyncedState: roomAttrNamespace.boolean('has-synced-state', readBoolean),
  isSynced: roomAttrNamespace.boolean('is-synced', readBoolean),
  isConnected: roomAttrNamespace.boolean('is-connected', readBoolean),
  hasRoster: roomAttrNamespace.boolean('has-roster', readBoolean),
  lastError: roomAttrNamespace.jsonOrNull(
    'last-error',
    readRoomErrorOrNullJson
  ),
} as const;
