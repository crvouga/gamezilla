import {
  isMessageEnvelope,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import type {
  RoomCommandPayload,
  RoomEvent,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';
import type { RoomServer } from './room-server';

type ServiceControl<Identity> = {
  identity: Identity;
  disconnect: (identity: string | null) => void;
};

type ServiceBody = Record<string, unknown>;

const NO_CONTENT = (): Response => new Response(null, { status: 204 });
const BAD_REQUEST = (): Response => new Response(null, { status: 400 });

export async function handleRoomService<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
  Identity,
>(
  request: Request,
  server: RoomServer<S, C, E, Identity>,
  control: ServiceControl<Identity>
): Promise<Response> {
  if (request.method !== 'POST') return new Response(null, { status: 405 });
  const input: unknown = await request.json();
  if (!isPlainRecord(input)) return BAD_REQUEST();
  const answer = await dispatchServiceOperation(input, server, control);
  return answer ?? BAD_REQUEST();
}

async function dispatchServiceOperation<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
  Identity,
>(
  input: ServiceBody,
  server: RoomServer<S, C, E, Identity>,
  control: ServiceControl<Identity>
): Promise<Response | null> {
  switch (input['operation']) {
    case 'availability':
      return availabilityOperation(input, server);
    case 'read':
      return Response.json(await server.readCommittedState());
    case 'send':
      return sendOperation(input, server, control);
    case 'erase':
      return eraseOperation(input, server, control);
    case 'disconnect':
      return disconnectOperation(input, server, control);
    default:
      return null;
  }
}

async function availabilityOperation<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
  Identity,
>(
  input: ServiceBody,
  server: RoomServer<S, C, E, Identity>
): Promise<Response | null> {
  const available = input['available'];
  if (typeof available !== 'boolean') return null;
  await server.setAvailability(available);
  return NO_CONTENT();
}

async function sendOperation<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
  Identity,
>(
  input: ServiceBody,
  server: RoomServer<S, C, E, Identity>,
  control: ServiceControl<Identity>
): Promise<Response | null> {
  const commandId = input['commandId'];
  const payload = input['payload'];
  if (typeof commandId !== 'string' || commandId.length === 0) return null;
  if (!isMessageEnvelope(payload)) return null;
  const receipt = await server.injectServiceCommand({
    id: commandId,
    payload,
    identity: control.identity,
  });
  return Response.json(receipt);
}

async function eraseOperation<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
  Identity,
>(
  input: ServiceBody,
  server: RoomServer<S, C, E, Identity>,
  control: ServiceControl<Identity>
): Promise<Response | null> {
  const identity = input['identity'];
  const replacement = input['replacement'];
  if (typeof identity !== 'string' || identity.length === 0) return null;
  if (typeof replacement !== 'string' || replacement.length === 0) return null;
  await server.eraseIdentity({ identity, replacement });
  control.disconnect(identity);
  return NO_CONTENT();
}

function disconnectOperation<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
  Identity,
>(
  input: ServiceBody,
  server: RoomServer<S, C, E, Identity>,
  control: ServiceControl<Identity>
): Response | null {
  const identity = input['identity'];
  if (identity !== null && typeof identity !== 'string') return null;
  server.disconnectActor(identity);
  control.disconnect(identity);
  return NO_CONTENT();
}
