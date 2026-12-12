import {
  initialSpaceDeviceToken,
  SpaceDeviceControlAttr,
} from '@libs/spaces-device-shared-ts/space-device-state';
import { UseSpaceDevice } from '@libs/spaces-shared-ts/space-device-control';
import { SpaceMembersRoomAttr } from '@libs/spaces-shared-ts/space-members-messages';
import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import type { Kv } from '@pkgs/kv-root-shared-ts/interface';
import { RoomClient } from '@pkgs/room-root-client-ts/room-client';
import {
  CancelScheduleEffect,
  ScheduleEffect,
} from '@pkgs/room-root-shared-ts/builtin';
import type { ClientTransport } from '@pkgs/room-root-shared-ts/transport';
import type {
  RoomCommandPayload,
  RoomError,
  RoomEvent,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import {
  prepareSpaceDeviceCommand,
  spaceDeviceCanControl,
} from './space-device-command';
import { startSpaceHostSchedules } from './space-host-schedules';
import type { SpaceRoomModule } from './space-module-context';
import { createSpaceRoomStorage } from './space-room-storage';

export type CreateSpaceRoomParams = {
  spaceId: string;
  module: SpaceRoomModule;
  kv: Kv;
  myId: string;
  hostsSpace: boolean;
  transport: ClientTransport;
  clientId?: () => string;
  onError?: (error: RoomError | Error) => void;
};

function withHostSeat(state: RoomState, myId: string, clock: Clock): RoomState {
  const seats = SpaceMembersRoomAttr.seats.from(state);
  const joinedAt = new Date(clock.now()).toISOString();
  return {
    ...state,
    ...SpaceMembersRoomAttr.seats({ ...seats, [myId]: { joinedAt } }),
  };
}

export class SpaceRoomFactory {
  constructor(
    private readonly clock: Clock,
    private readonly timers: Timers,
    private readonly createId: CreateId
  ) {}

  async create(
    params: CreateSpaceRoomParams
  ): Promise<RoomClient<RoomState, RoomCommandPayload, RoomEvent, string>> {
    const { spaceId, kv, hostsSpace, module, myId } = params;
    const topic = `space:${spaceId}`;
    const clientStorage = await createSpaceRoomStorage(
      kv,
      spaceId,
      params.clientId?.()
    );

    let stopSchedules = (): void => {};
    const room = await RoomClient.open({
      onDestroy: () => stopSchedules(),
      topic,
      module: this.seatedModule(params),
      storage: clientStorage,
      transport: params.transport,
      identity: myId,
      clock: this.clock,
      timers: this.timers,
      createId: this.createId,
      ...(params.onError === undefined ? {} : { onError: params.onError }),
      prepareCommand: (state, payload) =>
        params.clientId === undefined
          ? payload
          : prepareSpaceDeviceCommand(state, payload, myId, params.clientId()),
      prepareSignal: (state, payload) =>
        params.clientId === undefined
          ? payload
          : prepareSpaceDeviceCommand(state, payload, myId, params.clientId()),
      effectHandlers: [
        {
          apply: (effect) =>
            ScheduleEffect.is(effect) || CancelScheduleEffect.is(effect),
        },
      ],
    });

    if (hostsSpace)
      stopSchedules = startSpaceHostSchedules(room, module, {
        clock: this.clock,
        timers: this.timers,
        createId: this.createId,
        topic,
        canControl: () =>
          params.clientId === undefined ||
          spaceDeviceCanControl(room.getSnapshot(), myId, params.clientId()),
      });
    return room;
  }

  private seatedModule(params: CreateSpaceRoomParams): SpaceRoomModule {
    const { module, hostsSpace, myId } = params;
    return {
      ...module,
      commands: {
        ...module.commands,
        initialState: () =>
          initialDeviceState(
            module.commands.initialState(),
            myId,
            params.clientId?.()
          ),
        handleCommand: (state, command, identity) => {
          const result = module.commands.handleCommand(
            hostsSpace ? withHostSeat(state, myId, this.clock) : state,
            params.clientId === undefined
              ? command
              : { ...command, clientId: params.clientId() },
            identity
          );
          return UseSpaceDevice.is(command.payload) && result.ok
            ? { ok: true, events: [] }
            : result;
        },
      },
    };
  }
}

function initialDeviceState(
  state: RoomState,
  memberId: string,
  clientId: string | undefined
): RoomState {
  if (clientId === undefined) return state;
  const viewingId = clientId.replace(/^away:/, '');
  return {
    ...state,
    ...SpaceDeviceControlAttr.controls({
      [memberId]: {
        clientId: viewingId,
        token: initialSpaceDeviceToken(viewingId),
      },
    }),
    ...SpaceDeviceControlAttr.roster([{ id: memberId, clientId: viewingId }]),
  };
}
