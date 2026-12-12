import { expect, test } from 'bun:test';
import { SubmitSimulationInput } from '@libs/game-simulation-shared-ts/simulation-messages';
import { SpaceDeviceControlAttr } from '@libs/spaces-device-shared-ts/space-device-state';
import { SpaceMembersRoomAttr } from '@libs/spaces-shared-ts/space-members-messages';
import { SubmitMatchSimulationInput } from '../src/simulation-match-input';
import { heldCodec, heldGame } from './reference-held-simulation';
import { liveSessionRoom } from './reference-live-session-room';
import { requestState } from './reference-simulation-room';

type Rig = Awaited<ReturnType<typeof liveSessionRoom>>;
type Client = Awaited<ReturnType<Rig['connect']>>;
async function input(
  client: Client,
  sequence: number,
  tickOffset = 1,
  value = 3
) {
  const snapshot = await requestState(client);
  return SubmitSimulationInput({
    version: 1,
    epoch: snapshot.epoch,
    playerId: 'white',
    sequence,
    tick: snapshot.tick + tickOffset,
    value,
  });
}
function transfer(rig: Rig) {
  const state = rig.sourceStates.get('space:alice') ?? {};
  rig.sourceStates.set('space:alice', {
    ...state,
    ...SpaceDeviceControlAttr.controls({
      alice: { clientId: 'phone', token: 'takeover' },
    }),
    ...SpaceDeviceControlAttr.roster([
      { id: 'alice', clientId: 'alice' },
      { id: 'alice', clientId: 'phone' },
    ]),
  });
}
async function devices() {
  const rig = await liveSessionRoom(false, heldGame, true);
  const old = await rig.connect('alice');
  const phone = await rig.connect('alice', undefined, 'phone');
  await rig.connect('bob');
  return { rig, old, phone };
}

test('matched arrival rejects captured old proof, resets queued inputs, accepts current controller and serves followers', async () => {
  const { rig, old, phone } = await devices();
  try {
    old.live.send(await input(old, 1, 20));
    await rig.settle();
    const delayed = SubmitMatchSimulationInput({
      spaceId: 'alice',
      clientId: 'alice',
      token: 'initial:alice',
      input: await input(old, 2),
    });
    transfer(rig);
    old.live.send(delayed);
    await rig.settle();
    expect(old.status.read().lastError).toMatchObject({
      reason: expect.stringContaining('source space'),
    });
    const current = await requestState(phone);
    expect(current.epoch).not.toBe(delayed.payload.input.payload.epoch);
    phone.live.send(await input(phone, 1));
    await rig.settle();
    await rig.advance(1);
    expect(heldCodec.decode((await requestState(old)).state)?.held).toBe(3);
    expect((await requestState(old)).acknowledged).toEqual({ white: 1 });
    old.live.send(
      SubmitMatchSimulationInput({
        spaceId: 'alice',
        clientId: 'phone',
        token: 'takeover',
        input: await input(old, 2, 1, 99),
      })
    );
    await rig.settle();
    await rig.advance(20);
    expect(heldCodec.decode((await requestState(old)).state)?.held).toBe(3);
    const follower = await rig.connect('eve');
    expect((await requestState(follower)).state).toBe(
      (await requestState(phone)).state
    );
    expect(rig.errors).toHaveLength(2);
  } finally {
    rig.dispose();
  }
});

test('silent takeover clears held input by the 250ms refresh plus read latency without waiting for another packet', async () => {
  const { rig, old, phone } = await devices();
  try {
    old.live.send(await input(old, 1));
    await rig.settle();
    await rig.advance(1);
    const before = await requestState(phone);
    expect(heldCodec.decode(before.state)?.held).toBe(3);
    transfer(rig);
    await rig.advance(16);
    const reset = await requestState(phone);
    expect(reset.epoch).not.toBe(before.epoch);
    expect(heldCodec.decode(reset.state)?.held).toBe(0);
    const distance = heldCodec.decode(reset.state)?.distance;
    await rig.advance(10);
    expect(heldCodec.decode((await requestState(old)).state)?.distance).toBe(
      distance
    );
    expect(rig.errors).toEqual([]);
  } finally {
    rig.dispose();
  }
  expect(rig.clock.pendingOneShotCount()).toBe(0);
});

test('guest-space ownership, missing membership and absent viewing roster never authorize matched inputs', async () => {
  const { rig, old } = await devices();
  try {
    const state = rig.sourceStates.get('space:alice') ?? {};
    for (const invalid of [
      { ...state, ...SpaceMembersRoomAttr.hostMemberId('someone-else') },
      { ...state, ...SpaceMembersRoomAttr.seats({}) },
      { ...state, ...SpaceDeviceControlAttr.roster([]) },
    ]) {
      rig.sourceStates.set('space:alice', invalid);
      old.live.send(await input(old, 1));
      await rig.settle();
    }
    await rig.advance(1);
    expect((await requestState(old)).acknowledged).toEqual({});
    expect(rig.errors).toHaveLength(3);
  } finally {
    rig.dispose();
  }
});
