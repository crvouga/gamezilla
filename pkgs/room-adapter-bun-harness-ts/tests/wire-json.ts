import type { RoomState } from '@pkgs/room-root-shared-ts/types';

function isJsonRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function requireRoomState(value: unknown, what: string): RoomState {
  if (!isJsonRecord(value)) throw new TypeError(`${what} is not a room state`);
  return value;
}

export async function readRoomState(
  response: Response,
  what: string
): Promise<RoomState> {
  const body: unknown = await response.json();
  return requireRoomState(body, what);
}

export async function readAcceptedState(
  response: Response,
  refusal: string
): Promise<RoomState> {
  const body: unknown = await response.json();
  if (!isJsonRecord(body) || body['ok'] !== true) throw new Error(refusal);
  return requireRoomState(body['state'], 'accepted room state');
}
