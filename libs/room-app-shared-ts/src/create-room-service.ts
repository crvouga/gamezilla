import { present } from '@pkgs/assert-root-shared-ts/present';
import { isPlainRecord, type Message } from '@pkgs/message-shared-ts/message';
import type {
  RoomServicePort,
  RoomServiceReceipt,
} from '@pkgs/room-root-shared-ts/room-service';
import type { RoomError, RoomState } from '@pkgs/room-root-shared-ts/types';
import { ROOM_ERROR_TYPES } from '@pkgs/room-root-shared-ts/types';

const ROOM_ERROR_TYPE_NAMES: readonly string[] = [...ROOM_ERROR_TYPES];

function isRoomErrorValue(value: unknown): value is RoomError {
  if (!isPlainRecord(value)) return false;
  const type = value['type'];
  return typeof type === 'string' && ROOM_ERROR_TYPE_NAMES.includes(type);
}

function requireRoomState(value: unknown): RoomState {
  if (!isPlainRecord(value)) throw new TypeError('room state is not a record');
  return value;
}

function requireRoomServiceReceipt(value: unknown): RoomServiceReceipt {
  if (!isPlainRecord(value) || typeof value['ok'] !== 'boolean')
    throw new TypeError('room service receipt is malformed');
  if (value['ok']) return { ok: true, state: requireRoomState(value['state']) };
  if (!isRoomErrorValue(value['error']))
    throw new TypeError('room service refusal has no known error type');
  return { ok: false, error: value['error'] };
}

type RoomNamespace = {
  idFromName(topic: string): object;
  get(id: object): { fetch(request: Request): Promise<Response> };
};

export function createRoomService(
  namespace: RoomNamespace | undefined
): RoomServicePort {
  return roomServiceClient((topic, request) => {
    if (namespace === undefined)
      throw new Error('Room service binding is missing');
    return namespace.get(namespace.idFromName(topic)).fetch(request);
  });
}

function roomServiceRequest(topic: string, input: object): Request {
  const url = new URL('https://room-service/room-service');
  url.searchParams.set('topic', topic);
  url.searchParams.set(
    'module',
    present(topic.split(':')[0], "topic.split(':')[0]")
  );
  return new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export function roomServiceClient(
  deliver: (topic: string, request: Request) => Promise<Response>
): RoomServicePort {
  const call = async (topic: string, input: object): Promise<Response> => {
    const response = await deliver(topic, roomServiceRequest(topic, input));
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`Room service refused ${response.status}`);
    }
    return response;
  };
  return {
    async setAvailability(topic, available) {
      const response = await call(topic, {
        operation: 'availability',
        available,
      });
      await response.body?.cancel();
    },
    async read(topic): Promise<RoomState> {
      const body: unknown = await (
        await call(topic, { operation: 'read' })
      ).json();
      return requireRoomState(body);
    },
    async send(topic, commandId, payload: Message) {
      const response = await call(topic, {
        operation: 'send',
        commandId,
        payload,
      });
      const body: unknown = await response.json();
      return requireRoomServiceReceipt(body);
    },
    async eraseIdentity(topic, identity, replacement) {
      const response = await call(topic, {
        operation: 'erase',
        identity,
        replacement,
      });
      await response.body?.cancel();
    },
    async disconnect(topic, identity) {
      const response = await call(topic, { operation: 'disconnect', identity });
      await response.body?.cancel();
    },
  };
}
