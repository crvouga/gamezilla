import { expect, test } from 'bun:test';
import {
  ClaimSimulationControl,
  SimulationSteeringChanged,
} from '@libs/game-session-shared-ts/simulation-steering';
import { SubmitSimulationInput } from '@libs/game-simulation-shared-ts/simulation-messages';
import {
  SpaceDeviceControlAttr,
  UseSpaceDevice,
} from '@libs/spaces-shared-ts/space-device-control';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { Message } from '@pkgs/message-shared-ts/message';
import type { RoomClient } from '@pkgs/room-root-client-ts/room-client';
import type { RoomState } from '@pkgs/room-root-shared-ts/types';
import { arenaCodec, arenaGame } from './reference-arena-game';
import { liveSessionRoom } from './reference-live-session-room';
import { requestState } from './reference-simulation-room';

type Client = RoomClient<RoomState, Message, Message, string>;
type Rig = Awaited<ReturnType<typeof liveSessionRoom>>;

function steeringSeat(rig: Rig) {
  let sequence = 0;
  const turn = async (device: Client) => {
    const snapshot = await requestState(device);
    device.sendSignal(
      SubmitSimulationInput({
        version: 1,
        epoch: snapshot.epoch,
        playerId: 'white',
        sequence: ++sequence,
        tick: snapshot.tick,
        value: { round: 1, turn: 'left' },
      })
    );
    await rig.settle();
    await rig.advance(1);
  };
  return turn;
}

async function steerThroughDevices(
  rig: Rig,
  first: Client,
  other: Client,
  steering: Record<string, string>[]
): Promise<void> {
  const turn = steeringSeat(rig);
  const applied = async () =>
    present(
      arenaCodec.decode((await requestState(first)).state),
      'arenaCodec .decode((await requestState(first)).state)'
    ).log.filter((entry) => entry.includes(':white:')).length;
  await rig.advance(2);
  await turn(other);
  expect(await applied()).toBe(0);
  await turn(first);
  expect(await applied()).toBe(1);
  await useDevice(rig, other, 'alice-phone');
  expect(steering.at(-1)).toMatchObject({ white: 'alice-phone' });
  await turn(first);
  expect(await applied()).toBe(1);
  await turn(other);
  expect(await applied()).toBe(2);
  expect(rig.errors).toEqual([
    expect.objectContaining({
      reason: 'this device no longer controls the space',
    }),
    expect.objectContaining({
      reason: 'this device no longer controls the space',
    }),
  ]);
  const phone = present(
    rig.transports.get('alice-phone'),
    "rig.transports.get('alice-phone')"
  );
  phone.closeFromServer();
  await rig.settle();
  await turn(first);
  expect(await applied()).toBe(2);
  await phone.connect();
  await rig.settle();
  await other.untilSynced();
  await requestState(other);
  expect(steering.at(-1)).toMatchObject({ white: 'alice-phone' });
  await turn(other);
  expect(await applied()).toBe(3);
  first.sendSignal(ClaimSimulationControl({ version: 1 }));
  await rig.settle();
  expect(steering.at(-1)).toMatchObject({ white: 'alice-phone' });
  await useDevice(rig, first, 'alice');
  await turn(first);
  expect(await applied()).toBe(4);
  expect(rig.errors).toHaveLength(4);
}

test('the explicit space controller steers the seat across disconnects and transfers', async () => {
  const rig = await liveSessionRoom(false, arenaGame);
  try {
    const first = await rig.connect('alice');
    await rig.connect('bob');
    await rig.connect('carol');
    const other = await rig.connect('alice', undefined, 'alice-phone');
    const steering: Record<string, string>[] = [];
    other.subscribeSignal((message) => {
      if (SimulationSteeringChanged.is(message))
        steering.push(message.payload.steering);
    });
    await steerThroughDevices(rig, first, other, steering);
  } finally {
    rig.dispose();
  }
});

test('a controller transfer invalidates inputs already queued by the former device', async () => {
  const rig = await liveSessionRoom();
  try {
    const first = await rig.connect('alice');
    await rig.connect('bob');
    const phone = await rig.connect('alice', undefined, 'alice-phone');
    const before = await requestState(first);
    first.sendSignal(
      SubmitSimulationInput({
        version: 1,
        epoch: before.epoch,
        playerId: 'white',
        sequence: 1,
        tick: before.tick + 5,
        value: 7,
      })
    );
    await rig.settle();
    phone.dispatch(
      UseSpaceDevice({
        clientId: 'alice-phone',
        expectedToken:
          SpaceDeviceControlAttr.controls.from(phone.getSnapshot())['alice']
            ?.token ?? null,
      })
    );
    await rig.settle();
    const transferred = await requestState(phone);
    expect(transferred.epoch).not.toBe(before.epoch);
    expect(transferred.paused).toBe(false);
    await rig.advance(7);
    const after = await requestState(phone);
    expect(after.acknowledged).toEqual({});
    expect(after.state).not.toContain(':white:1:7');
    phone.sendSignal(
      SubmitSimulationInput({
        version: 1,
        epoch: after.epoch,
        playerId: 'white',
        sequence: 1,
        tick: after.tick + 1,
        value: 3,
      })
    );
    await rig.settle();
    await rig.advance(1);
    expect((await requestState(phone)).acknowledged).toEqual({ white: 1 });
    expect(rig.errors).toEqual([]);
  } finally {
    rig.dispose();
  }
});

async function useDevice(rig: Rig, client: Client, clientId: string) {
  client.dispatch(
    UseSpaceDevice({
      clientId,
      expectedToken:
        SpaceDeviceControlAttr.controls.from(client.getSnapshot())['alice']
          ?.token ?? null,
    })
  );
  await rig.settle();
}
