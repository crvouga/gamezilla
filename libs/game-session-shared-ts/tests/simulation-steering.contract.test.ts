import { expect, test } from 'bun:test';
import {
  ClaimSimulationControl,
  SimulationSteeringChanged,
} from '@libs/game-session-shared-ts/simulation-steering';
import { SubmitSimulationInput } from '@libs/game-simulation-shared-ts/simulation-messages';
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
  other.sendSignal(ClaimSimulationControl({ version: 1 }));
  await rig.settle();
  expect(steering.at(-1)).toMatchObject({ white: 'alice-phone' });
  await turn(first);
  expect(await applied()).toBe(1);
  await turn(other);
  expect(await applied()).toBe(2);
  expect(rig.errors).toEqual([
    expect.objectContaining({
      reason: 'another of your devices steers this game',
    }),
    expect.objectContaining({
      reason: 'another of your devices steers this game',
    }),
  ]);
  const phone = present(
    rig.transports.get('alice-phone'),
    "rig.transports.get('alice-phone')"
  );
  phone.closeFromServer();
  await rig.settle();
  await turn(first);
  expect(await applied()).toBe(3);
  await phone.connect();
  await rig.settle();
  await other.untilSynced();
  await requestState(other);
  expect(steering.at(-1)).toMatchObject({ white: 'alice' });
  await turn(other);
  expect(await applied()).toBe(3);
  other.sendSignal(ClaimSimulationControl({ version: 1 }));
  await rig.settle();
  await turn(other);
  expect(await applied()).toBe(4);
  expect(rig.errors).toHaveLength(3);
}

test("one of a person's devices steers their seat until another of theirs claims it", async () => {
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
