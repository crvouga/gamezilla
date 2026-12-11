import { RequestSimulationSnapshot } from '@libs/game-simulation-protocol-shared-ts/simulation-snapshot-request';
import {
  SpaceDeviceControlAttr,
  SpaceDeviceControlChanged,
} from '@libs/space-device-shared-ts/space-device-state';
import { isViewingSpaceClient } from '@libs/space-device-shared-ts/space-presence-client-id';
import {
  createMessageNamespace,
  isMessageEnvelope,
  isPlainRecord,
  type Message,
} from '@pkgs/message-shared-ts/message';
import type { RoomRuntime } from '@pkgs/room-root-shared-ts/runtime';
import { isReservedRoomIdentity } from '@pkgs/room-root-shared-ts/service-identity';
import {
  type HandleResult,
  ROOM_ERROR_TYPE,
  type RoomCommand,
  type RoomError,
  type RoomModule,
  type RoomState,
} from '@pkgs/room-root-shared-ts/types';
import { NoteActivity } from './space-activity';
import { AnnounceMemberJoined } from './space-log-messages';
import { MarkQuiet } from './space-quiet';

export type {
  SpaceDeviceControl,
  SpaceDeviceControls,
} from '@libs/space-device-shared-ts/space-device-state';
export { SpaceDeviceControlAttr } from '@libs/space-device-shared-ts/space-device-state';

const nonempty = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0;
export const spaceDeviceCmdNs = createMessageNamespace('space-device-cmd');
export const UseSpaceDevice = spaceDeviceCmdNs(
  'use-device',
  (value): value is { clientId: string; expectedToken: string | null } =>
    isPlainRecord(value) &&
    nonempty(value['clientId']) &&
    (value['expectedToken'] === null || nonempty(value['expectedToken']))
);
export const SpaceDeviceCommand = spaceDeviceCmdNs(
  'command',
  (value): value is { clientId: string; token: string; command: Message } =>
    isPlainRecord(value) &&
    nonempty(value['clientId']) &&
    nonempty(value['token']) &&
    isMessageEnvelope(value['command'])
);
export function isSpaceDevicePassiveCommand(payload: Message): boolean {
  return (
    RequestSimulationSnapshot.is(payload) ||
    NoteActivity.is(payload) ||
    MarkQuiet.is(payload) ||
    AnnounceMemberJoined.is(payload)
  );
}
const denied = (reason: string): RoomError => ({
  type: ROOM_ERROR_TYPE.unauthorized,
  reason,
});
const conflict = (reason: string): RoomError => ({
  type: ROOM_ERROR_TYPE.conflict,
  reason,
});
function viewing(
  state: RoomState,
  identity: string,
  clientId: string
): boolean {
  return (
    isViewingSpaceClient(clientId) &&
    SpaceDeviceControlAttr.roster
      .from(state)
      .some((actor) => actor.id === identity && actor.clientId === clientId)
  );
}
export function useSpaceDevice(
  state: RoomState,
  command: RoomCommand,
  identity: string
): HandleResult {
  if (!UseSpaceDevice.is(command.payload))
    return { ok: false, error: denied('invalid device claim') };
  const claim = command.payload.payload;
  if (
    command.clientId !== claim.clientId ||
    !viewing(state, identity, claim.clientId)
  )
    return {
      ok: false,
      error: denied('device must belong to the connected member'),
    };
  const control = SpaceDeviceControlAttr.controls.from(state)[identity];
  if ((control?.token ?? null) !== claim.expectedToken)
    return {
      ok: false,
      error: conflict('device control changed; refresh before taking control'),
    };
  return {
    ok: true,
    events: [
      SpaceDeviceControlChanged({
        memberId: identity,
        clientId: claim.clientId,
        token: command.id,
      }),
    ],
  };
}
type CheckedCommand =
  | { command: RoomCommand; error: null }
  | { error: RoomError };

function unwrapEnvelope(
  state: RoomState,
  command: RoomCommand,
  identity: string,
  envelope: ReturnType<typeof SpaceDeviceCommand>['payload']
): CheckedCommand {
  const control = SpaceDeviceControlAttr.controls.from(state)[identity];
  if (
    command.clientId !== envelope.clientId ||
    !viewing(state, identity, envelope.clientId)
  )
    return { error: denied('device must belong to the connected member') };
  if (
    control?.clientId !== envelope.clientId ||
    control.token !== envelope.token
  )
    return { error: conflict('this device no longer controls the space') };
  if (
    envelope.command.type === SpaceDeviceCommand.type ||
    envelope.command.type === UseSpaceDevice.type
  )
    return { error: denied('nested device commands are not allowed') };
  return { command: { ...command, payload: envelope.command }, error: null };
}

function passiveCommand(command: RoomCommand): CheckedCommand {
  const payload = command.payload;
  if (
    (NoteActivity.is(payload) || MarkQuiet.is(payload)) &&
    command.clientId !== undefined &&
    command.clientId !== payload.payload.clientId
  )
    return { error: denied('presence must belong to the connected device') };
  return { command, error: null };
}

export function unwrapSpaceDeviceCommand(
  state: RoomState,
  command: RoomCommand,
  identity: string,
  allowUninitialized = false
): CheckedCommand {
  if (SpaceDeviceCommand.is(command.payload))
    return unwrapEnvelope(state, command, identity, command.payload.payload);
  if (isReservedRoomIdentity(identity)) return { command, error: null };
  if (isSpaceDevicePassiveCommand(command.payload))
    return passiveCommand(command);
  if (
    (command.clientId !== undefined && !allowUninitialized) ||
    Object.hasOwn(SpaceDeviceControlAttr.controls.from(state), identity)
  )
    return { error: denied('send a command from the controlling device') };
  return { command, error: null };
}

type Factory = NonNullable<
  RoomModule<RoomState, Message, Message, string>['createRuntime']
>;

export function deviceControlledRuntime(create: Factory): Factory {
  return (ports) => {
    const runtime = create(ports);
    let state: RoomState = {};
    const guarded: RoomRuntime<RoomState, Message, string> = {
      ...(runtime.recover === undefined
        ? {}
        : {
            recover: (current: RoomState, payload: Message) =>
              runtime.recover?.(current, payload) ?? null,
          }),
      ...(runtime.project === undefined
        ? {}
        : {
            project: (current: RoomState) =>
              runtime.project?.(current) ?? current,
          }),
      update(current) {
        state = current;
        runtime.update?.(current);
      },
      presence: (actors) => runtime.presence?.(actors),
      dispose: () => runtime.dispose?.(),
      receive(command, identity, actor) {
        const checked = unwrapSpaceDeviceCommand(state, command, identity);
        if (checked.error !== null) return checked.error;
        if (runtime.receive !== undefined)
          return runtime.receive(checked.command, identity, actor);
        return {
          type: ROOM_ERROR_TYPE.invalidCommand,
          reason: 'this room does not accept signals',
        };
      },
    };
    return guarded;
  };
}
