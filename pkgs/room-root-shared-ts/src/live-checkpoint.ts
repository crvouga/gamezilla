import type { Message } from '@pkgs/message-shared-ts/message';
import { isMessageEnvelope } from '@pkgs/message-shared-ts/message';

export const ROOM_LIVE_CHECKPOINT_MAX_BYTES = 1_048_576;
const MAX_UTF8_BYTES_PER_UTF16_UNIT = 3;
export type RoomLiveCheckpoint = {
  readonly atSeq: number;
  readonly payload: Message;
};

export function roomLiveCheckpoint(
  atSeq: number,
  payload: Message
): RoomLiveCheckpoint {
  if (!Number.isSafeInteger(atSeq) || atSeq < 0 || !isMessageEnvelope(payload))
    throw new Error('invalid room live checkpoint');
  const checkpoint = { atSeq, payload };
  const text = JSON.stringify(checkpoint);
  if (
    text.length * MAX_UTF8_BYTES_PER_UTF16_UNIT >
      ROOM_LIVE_CHECKPOINT_MAX_BYTES &&
    new TextEncoder().encode(text).byteLength > ROOM_LIVE_CHECKPOINT_MAX_BYTES
  )
    throw new Error('room live checkpoint exceeds its byte limit');
  return structuredClone(checkpoint);
}

export function parseRoomLiveCheckpoint(
  value: unknown
): RoomLiveCheckpoint | null {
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
    return roomLiveCheckpoint(value.atSeq, value.payload);
  } catch {
    return null;
  }
}
