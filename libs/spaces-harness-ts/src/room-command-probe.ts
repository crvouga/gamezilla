import type { HarnessRoomNode } from '@libs/harness-ts/composition';
import { initialSpaceDeviceToken } from '@libs/spaces-device-shared-ts/space-device-state';
import {
  isSpaceDevicePassiveCommand,
  SpaceDeviceCommand,
  SpaceDeviceControlAttr,
  UseSpaceDevice,
} from '@libs/spaces-shared-ts/space-device-control';
import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import type { Message } from '@pkgs/message-shared-ts/message';
import type { ClientTransport } from '@pkgs/room-root-shared-ts/transport';
import type { RoomError } from '@pkgs/room-root-shared-ts/types';
import { ROOM_ERROR_TYPE } from '@pkgs/room-root-shared-ts/types';
import {
  parseServerToClientWire,
  ROOM_WIRE_KIND,
  type ServerToClientWire,
  WIRE_VERSION,
} from '@pkgs/room-root-shared-ts/wire';

export type RoomAnswer =
  | { readonly kind: 'committed' }
  | {
      readonly kind: 'rejected';
      readonly error: RoomError;
    };

export type RoomCommandProbe = {
  readonly send: (command: {
    readonly payload: Message;
    readonly commandId: string;
    readonly nowMs: number;
  }) => Promise<RoomAnswer>;
  readonly close: () => void;
};

const ANSWER_TURN_LIMIT = 1_000;
const NOT_IN_SPACE = 'not in the space';

type ProbeIdentity = {
  readonly spaceId: string;
  readonly identity: string;
  readonly installId: string;
  readonly sessionToken?: string | null;
  readonly clock: Clock;
  readonly timers: Timers;
};

function frameOf(raw: unknown): ServerToClientWire | null {
  const value: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw;
  return parseServerToClientWire(value);
}

function collectFrames(transport: ClientTransport): {
  readonly frames: ServerToClientWire[];
  readonly unsubscribe: () => void;
} {
  const frames: ServerToClientWire[] = [];
  const unsubscribe = transport.subscribe((raw) => {
    const frame = frameOf(raw);
    if (frame !== null) frames.push(frame);
  });
  return { frames, unsubscribe };
}

function createProbeTransport(
  node: HarnessRoomNode,
  identity: ProbeIdentity,
  clientId: string
): ClientTransport {
  return node.createTransport({
    topic: `space:${identity.spaceId}`,
    module: 'space',
    apiUrl: '',
    identity: identity.identity,
    installId: identity.installId,
    clientId,
    getSessionToken: () => identity.sessionToken ?? null,
    clock: identity.clock,
    timers: identity.timers,
    random: () => 0.5,
  });
}

export function asControllingDevice(
  node: HarnessRoomNode,
  device: {
    readonly topic: string;
    readonly identity: string;
    readonly clientId: string;
  },
  payload: Message
): Message {
  if (
    UseSpaceDevice.is(payload) ||
    SpaceDeviceCommand.is(payload) ||
    isSpaceDevicePassiveCommand(payload)
  )
    return payload;
  const state = node.inspect(device.topic)?.committedState;
  const control =
    state === undefined
      ? undefined
      : SpaceDeviceControlAttr.controls.from(state)[device.identity];
  return SpaceDeviceCommand({
    clientId: device.clientId,
    token: control?.token ?? initialSpaceDeviceToken(device.clientId),
    command: payload,
  });
}

function sendCommand(
  transport: ClientTransport,
  command: {
    readonly commandId: string;
    readonly nowMs: number;
    readonly payload: Message;
  }
): void {
  transport.sendJson({
    v: WIRE_VERSION,
    kind: ROOM_WIRE_KIND.command,
    id: command.commandId,
    ts: command.nowMs,
    payload: command.payload,
  });
}

function answerIn(
  frames: readonly ServerToClientWire[],
  id: string
): RoomAnswer | null {
  for (const frame of frames) {
    if (!('commandId' in frame) || frame.commandId !== id) continue;
    if (frame.kind === ROOM_WIRE_KIND.committed) return { kind: 'committed' };
    if (frame.kind === ROOM_WIRE_KIND.rejected) {
      return { kind: 'rejected', error: frame.error };
    }
  }
  return null;
}

async function awaitAnswer(
  frames: readonly ServerToClientWire[],
  commandId: string
): Promise<RoomAnswer> {
  for (let turn = 0; turn < ANSWER_TURN_LIMIT; turn += 1) {
    const answer = answerIn(frames, commandId);
    if (answer !== null) return answer;
    await Promise.resolve();
  }
  throw new Error('the space room never answered the command');
}

function isNotInSpace(cause: unknown): boolean {
  return cause instanceof Error && cause.message === NOT_IN_SPACE;
}

async function connectOrRejection(
  transport: ClientTransport
): Promise<RoomAnswer | null> {
  try {
    if (!transport.isConnected) await transport.connect();
    return null;
  } catch (cause) {
    if (!isNotInSpace(cause)) throw cause;
    return {
      kind: 'rejected',
      error: { type: ROOM_ERROR_TYPE.unauthorized, reason: NOT_IN_SPACE },
    };
  }
}

export async function openRoomCommandProbe(
  node: HarnessRoomNode,
  args: ProbeIdentity & { readonly clientId: string }
): Promise<RoomCommandProbe | null> {
  const transport = createProbeTransport(node, args, args.clientId);
  const { frames } = collectFrames(transport);
  try {
    await transport.connect();
  } catch (cause) {
    transport.destroy();
    if (!isNotInSpace(cause)) throw cause;
    return null;
  }
  return {
    send: async (command) => {
      sendCommand(transport, {
        ...command,
        payload: asControllingDevice(
          node,
          { ...args, topic: `space:${args.spaceId}` },
          command.payload
        ),
      });
      const answer = await awaitAnswer(frames, command.commandId);
      frames.length = 0;
      return answer;
    },
    close: () => transport.destroy(),
  };
}

export async function answerOfRoomCommand(
  node: HarnessRoomNode,
  args: ProbeIdentity & {
    readonly payload: Message;
    readonly commandId: string;
    readonly nowMs: number;
    readonly transport?: ClientTransport;
    readonly clientId?: string;
    readonly beforeSend?: () => Promise<void>;
  }
): Promise<RoomAnswer> {
  const { commandId } = args;
  const clientId = args.clientId ?? `${commandId}-probe`;
  const transport =
    args.transport ?? createProbeTransport(node, args, clientId);
  const { frames, unsubscribe } = collectFrames(transport);
  try {
    const rejection = await connectOrRejection(transport);
    if (rejection !== null) return rejection;
    await args.beforeSend?.();
    sendCommand(transport, {
      commandId,
      nowMs: args.nowMs,
      payload: asControllingDevice(
        node,
        { topic: `space:${args.spaceId}`, identity: args.identity, clientId },
        args.payload
      ),
    });
    return await awaitAnswer(frames, commandId);
  } finally {
    unsubscribe();
    if (args.transport === undefined) transport.destroy();
  }
}
