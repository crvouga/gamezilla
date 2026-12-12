import { isMessageEnvelope } from '@pkgs/message-shared-ts/message';
import {
  type CommandFrame,
  type CommitArgs,
  type RoomConnection,
  rejectedFrame,
} from '@pkgs/room-root-shared-ts/room-server-types';
import type { RoomStorage } from '@pkgs/room-root-shared-ts/server-core-storage';
import type {
  HandleResult,
  RoomCommand,
  RoomError,
  RoomEvent,
} from '@pkgs/room-root-shared-ts/types';
import { ROOM_ERROR_TYPE } from '@pkgs/room-root-shared-ts/types';
import { refuseConnectionCommand } from './room-server-connections';
import { sendDedupReplay } from './room-server-fanout';
import { sessionDenial } from './session-grant';

export type ProcessRoomCommandArgs = {
  readonly connection: RoomConnection | undefined;
  readonly connections: Map<string, RoomConnection>;
  readonly storage: RoomStorage;
  readonly topic: string;
  readonly parsed: CommandFrame;
  readonly now: () => number;
  readonly view: (
    connection: RoomConnection
  ) => Parameters<typeof sendDedupReplay>[3];
  readonly authorize: (
    command: RoomCommand,
    grants: readonly string[]
  ) => Promise<RoomError | null>;
  readonly handle: (command: RoomCommand) => HandleResult;
  readonly reject: (
    id: string,
    error: RoomError,
    send: RoomConnection['send']
  ) => Promise<void>;
  readonly commit: (args: CommitArgs<RoomEvent>) => Promise<void>;
};

const INVALID_ENVELOPE_ERROR: RoomError = {
  type: ROOM_ERROR_TYPE.invalidCommand,
  reason: 'not a valid message envelope',
};

export async function processRoomCommand(
  args: ProcessRoomCommandArgs
): Promise<void> {
  const conn = args.connection;
  if (conn === undefined) return;
  const commandId = args.parsed.id;
  const prior = await args.storage.getDedupOutcome(args.topic, commandId);
  if (args.connections.get(conn.id) !== conn) return;
  if (prior !== null && conn.view.mode !== 'presence') {
    sendDedupReplay(conn.send, commandId, prior, args.view(conn));
    return;
  }
  if (refuseConnectionCommand(conn, args.connections, commandId)) return;
  if (!isMessageEnvelope(args.parsed.payload)) {
    await args.reject(commandId, INVALID_ENVELOPE_ERROR, conn.send);
    return;
  }
  const command: RoomCommand = {
    id: commandId,
    ts: args.now(),
    payload: args.parsed.payload,
    clientId: conn.actor.clientId,
  };
  if (await refuseUnadmitted(args, conn, command)) return;
  const result = args.handle(command);
  if (!result.ok) {
    await args.reject(commandId, result.error, conn.send);
    return;
  }
  await args.commit({
    actor: conn.actor,
    commandId,
    events: result.events,
    effects: result.effects ?? [],
  });
}

async function refuseUnadmitted(
  args: ProcessRoomCommandArgs,
  conn: RoomConnection,
  command: RoomCommand
): Promise<boolean> {
  const denied = await args.authorize(command, conn.grants);
  if (args.connections.get(conn.id) !== conn) return true;
  if (refuseConnectionCommand(conn, args.connections, command.id)) return true;
  const refusal = sessionDenial(denied, conn.grants, args.now());
  if (refusal === null) return false;
  if (denied === null) conn.send(rejectedFrame(command.id, refusal));
  else await args.reject(command.id, refusal, conn.send);
  return true;
}
