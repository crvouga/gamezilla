import { SpaceMembersRoomAttr } from '@libs/spaces-shared-ts/space-members-messages';
import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import type { Kv } from '@pkgs/kv-root-shared-ts/interface';
import { keyValueRoomClientKeywords } from '@pkgs/room-root-client-ts/keys';
import { RoomClient } from '@pkgs/room-root-client-ts/room-client';
import { KeyValueClientRoomStorage } from '@pkgs/room-root-client-ts/storage';
import {
  CancelScheduleEffect,
  ScheduleEffect,
} from '@pkgs/room-root-shared-ts/builtin';
import type { ClientTransport } from '@pkgs/room-root-shared-ts/transport';
import type {
  RoomCommandPayload,
  RoomEvent,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import { startSpaceHostSchedules } from './space-host-schedules';
import type { SpaceRoomModule } from './space-module-context';

export type CreateSpaceRoomParams = {
  spaceId: string;
  module: SpaceRoomModule;
  kv: Kv;
  myId: string;
  hostsSpace: boolean;
  transport: ClientTransport;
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
    const { committed, queue } = keyValueRoomClientKeywords(spaceId);
    const clientStorage = new KeyValueClientRoomStorage(kv, committed, queue);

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
      });
    return room;
  }

  private seatedModule(params: CreateSpaceRoomParams): SpaceRoomModule {
    const { module, hostsSpace, myId } = params;
    return {
      ...module,
      handle: (state, command, identity) =>
        module.handle(
          hostsSpace ? withHostSeat(state, myId, this.clock) : state,
          command,
          identity
        ),
    };
  }
}
