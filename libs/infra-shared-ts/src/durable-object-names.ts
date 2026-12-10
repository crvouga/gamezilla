import type { RoomMigration } from './worker-lifecycle';

export const ROOM_CLASS = 'RoomServer';
export const LEGACY_ROOM_CLASS = 'RoomServerDurableObject';
export const PUBSUB_HUB_CLASS = 'PubSubHub';
export const LEGACY_PUBSUB_HUB_CLASS = 'PubSubHubDurableObject';
export const DURABLE_OBJECT_NAMES_TAG = 'v7-app-durable-object-names';

export function isRoomClass(name: string): boolean {
  return name === ROOM_CLASS || name === LEGACY_ROOM_CLASS;
}

export function adoptedRooms(tag: string): RoomMigration {
  return { tag, new_sqlite_classes: [LEGACY_ROOM_CLASS] };
}

export function transferredRooms(
  tag: string,
  fromScript: string,
  fromClass: string = LEGACY_ROOM_CLASS
): RoomMigration {
  return {
    tag,
    transferred_classes: [
      { from: fromClass, from_script: fromScript, to: ROOM_CLASS },
    ],
  };
}

const HUB_RENAME = { from: LEGACY_PUBSUB_HUB_CLASS, to: PUBSUB_HUB_CLASS };

export function renameRoomsAndHub(): RoomMigration {
  return {
    tag: DURABLE_OBJECT_NAMES_TAG,
    renamed_classes: [{ from: LEGACY_ROOM_CLASS, to: ROOM_CLASS }, HUB_RENAME],
  };
}

export function renameHubOnly(): RoomMigration {
  return { tag: DURABLE_OBJECT_NAMES_TAG, renamed_classes: [HUB_RENAME] };
}
