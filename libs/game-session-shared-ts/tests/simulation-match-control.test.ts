import { expect, test } from 'bun:test';
import { SpaceDeviceControlAttr } from '@libs/spaces-device-shared-ts/space-device-state';
import { SpaceMembersRoomAttr } from '@libs/spaces-shared-ts/space-members-messages';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { RoomState } from '@pkgs/room-root-shared-ts/types';
import { MatchSimulationControl } from '../src/simulation-match-control';
import { liveSessionRoom } from './reference-live-session-room';

const proof = { spaceId: 'home', clientId: 'alice', token: 'initial:alice' };
const source = {
  ...SpaceMembersRoomAttr.hostMemberId('alice'),
  ...SpaceMembersRoomAttr.seats({ alice: { joinedAt: '2026-12-10' } }),
  ...SpaceDeviceControlAttr.controls({ alice: proof }),
  ...SpaceDeviceControlAttr.roster([{ id: 'alice', clientId: 'alice' }]),
};

function controlRig(readRoom: () => Promise<RoomState>) {
  const time = createHarnessClock();
  const queued: (() => void)[] = [];
  let resets = 0;
  const control = new MatchSimulationControl(
    {
      ...time,
      readRoom,
      enqueue: (work) => queued.push(work),
      saveLiveState: async () => true,
      commitCommand: async () => undefined,
      broadcast: () => undefined,
      onError: (error) => {
        throw error;
      },
    },
    () => {
      resets += 1;
    }
  );
  return {
    ...time,
    control,
    resets: () => resets,
    flush: async () => {
      for (let turn = 0; turn < 10; turn++) await Promise.resolve();
      for (const work of queued.splice(0)) work();
    },
  };
}

test('source read failure rejects input and releases an already held controller', async () => {
  let failed = false;
  const rig = controlRig(async () => {
    if (failed) throw new Error('source offline');
    return source;
  });
  try {
    expect(await rig.control.accept('alice', proof)).toBe(true);
    failed = true;
    rig.clock.advance(250);
    await rig.flush();
    expect(rig.resets()).toBe(1);
    expect(await rig.control.accept('alice', proof)).toBe(false);
    expect(rig.resets()).toBe(1);
  } finally {
    rig.control.dispose();
  }
});

test('slow source reads coalesce, do not queue tick work, and cannot reset after disposal', async () => {
  let reads = 0;
  let finish: (state: RoomState) => void = () => undefined;
  const rig = controlRig(() => {
    reads += 1;
    return reads === 1
      ? Promise.resolve(source)
      : new Promise((resolve) => {
          finish = resolve;
        });
  });
  expect(await rig.control.accept('alice', proof)).toBe(true);
  rig.clock.advance(250);
  rig.clock.advance(1000);
  expect(reads).toBe(2);
  rig.control.dispose();
  finish({});
  await rig.flush();
  rig.clock.advance(1000);
  expect(reads).toBe(2);
  expect(rig.resets()).toBe(0);
});

test('persisted space state without host metadata learns its host only from trusted host admission', async () => {
  const before = await liveSessionRoom();
  const storage = before.storage;
  expect(
    SpaceMembersRoomAttr.hostMemberId.from(before.server.getCommittedState())
  ).toBeNull();
  before.dispose();
  const restored = await liveSessionRoom(false, undefined, false, {
    storage,
    at: 0,
  });
  try {
    await restored.connect('bob');
    expect(
      SpaceMembersRoomAttr.hostMemberId.from(
        restored.server.getCommittedState()
      )
    ).toBeNull();
    await restored.connect('alice');
    expect(
      SpaceMembersRoomAttr.hostMemberId.from(
        restored.server.getCommittedState()
      )
    ).toBe('alice');
  } finally {
    restored.dispose();
  }
});
