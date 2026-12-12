import type { Message } from '@pkgs/message-shared-ts/message';
import { isMessageEnvelope } from '@pkgs/message-shared-ts/message';

export const ROOM_LIVE_STATE_MAX_BYTES = 1_048_576;
const MAX_UTF8_BYTES_PER_UTF16_UNIT = 3;
export type RoomLiveState = {
  readonly atSeq: number;
  readonly revision?: number;
  readonly payload: Message;
};

export function roomLiveState(
  atSeq: number,
  payload: Message,
  revision?: number
): RoomLiveState {
  if (!Number.isSafeInteger(atSeq) || atSeq < 0 || !isMessageEnvelope(payload))
    throw new Error('invalid room live state');
  if (
    revision !== undefined &&
    (!Number.isSafeInteger(revision) || revision < 0)
  )
    throw new Error('invalid live state revision');
  const state =
    revision === undefined ? { atSeq, payload } : { atSeq, payload, revision };
  const text = JSON.stringify(state);
  if (
    text.length * MAX_UTF8_BYTES_PER_UTF16_UNIT > ROOM_LIVE_STATE_MAX_BYTES &&
    new TextEncoder().encode(text).byteLength > ROOM_LIVE_STATE_MAX_BYTES
  )
    throw new Error('room live state exceeds its byte limit');
  return structuredClone(state);
}

export function parseRoomLiveState(value: unknown): RoomLiveState | null {
  if (
    value === null ||
    typeof value !== 'object' ||
    !('atSeq' in value) ||
    !('payload' in value) ||
    typeof value.atSeq !== 'number' ||
    !isMessageEnvelope(value.payload)
  )
    return null;
  try {
    const revision = 'revision' in value ? value.revision : undefined;
    if (revision !== undefined && typeof revision !== 'number') return null;
    return roomLiveState(value.atSeq, value.payload, revision);
  } catch {
    return null;
  }
}

export function supersededLiveState(
  current: RoomLiveState | null | undefined,
  atSeq: number,
  revision: number | undefined
): boolean {
  return (
    revision !== undefined &&
    current?.atSeq === atSeq &&
    current.revision !== undefined &&
    current.revision >= revision
  );
}
