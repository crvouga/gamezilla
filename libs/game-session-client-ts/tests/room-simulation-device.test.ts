import { expect, test } from 'bun:test';
import { SimulationStateChanged } from '@libs/game-simulation-shared-ts/simulation-messages';
import { deviceSimulation } from './reference-device-simulation';

test('a follower observes the shared court without starting a runner or accepting input', async () => {
  const rig = deviceSimulation();
  const follower = rig.device('phone');
  const watching = follower.connect();
  const first = rig.device('first');
  let playing: ReturnType<typeof first.connect> | undefined;
  try {
    await rig.settle();
    rig.clock.advance(100);
    expect(follower.loads()).toBe(0);
    expect(follower.commands).toEqual([]);
    expect(follower.saved).toEqual([]);
    expect(watching.replica.control('white', 1)).toBe(false);
    playing = first.connect();
    await rig.settle();
    rig.clock.advance(50);
    await rig.settle();
    rig.clock.advance(20);
    expect(follower.view().position).not.toBeNull();
    expect(follower.view().stale).toBe(false);
    expect(watching.replica.control('white', 1)).toBe(false);
    expect(follower.sent.filter(SimulationStateChanged.is)).toEqual([]);
    expect(follower.commands).toEqual([]);
    expect(follower.saved).toEqual([]);
    expect('claim' in watching).toBe(false);
    expect(rig.errors).toEqual([]);
  } finally {
    watching.dispose();
    playing?.dispose();
  }
  expect(rig.clock.pendingOneShotCount()).toBe(0);
});

test('explicit transfer stops the old runner and resumes from shared state on the new controller', async () => {
  const rig = deviceSimulation();
  const first = rig.device('first');
  const phone = rig.device('phone');
  const a = first.connect();
  const b = phone.connect();
  try {
    await rig.settle();
    rig.clock.advance(50);
    await rig.settle();
    const epoch = rig.current()?.execution?.epoch;
    const streamed = first.sent
      .filter(SimulationStateChanged.is)
      .at(-1)?.payload;
    expect(streamed?.tick).toBeGreaterThan(rig.current()?.execution?.tick ?? 0);
    const oldCommands = first.commands.length;
    const oldSnapshots = first.sent.filter(SimulationStateChanged.is).length;
    rig.transfer('phone', 'phone-1');
    expect(a.replica.control('white', 2)).toBe(false);
    await rig.settle();
    expect(phone.loads()).toBe(1);
    expect(rig.current()?.execution?.epoch).not.toBe(epoch);
    expect(rig.current()?.fen).toBe(streamed?.state);
    expect(rig.current()?.execution?.tick).toBe(streamed?.tick);
    rig.clock.advance(50);
    await rig.settle();
    rig.clock.advance(20);
    expect(first.commands).toHaveLength(oldCommands);
    expect(first.sent.filter(SimulationStateChanged.is)).toHaveLength(
      oldSnapshots
    );
    expect(first.view().stale).toBe(false);
    expect(b.replica.control('white', 3)).toBe(true);
    rig.sync(false);
    rig.clock.advance(50);
    await rig.settle();
    expect(phone.sent.filter(SimulationStateChanged.is).length).toBeGreaterThan(
      0
    );
    expect(b.replica.control('white', 4)).toBe(true);
    rig.sync(true);
    rig.transfer('first', 'first-2');
    await rig.settle();
    expect(first.loads()).toBe(2);
    expect(b.replica.control('white', 5)).toBe(false);
    expect(rig.errors).toEqual([]);
  } finally {
    a.dispose();
    b.dispose();
  }
  expect(rig.clock.pendingOneShotCount()).toBe(0);
});

test('an outstanding restore cannot resurrect a revoked runner after this device regains control', async () => {
  const rig = deviceSimulation();
  const first = rig.device('first');
  const pending = first.delayRestore();
  const connection = first.connect();
  try {
    await rig.settle();
    rig.transfer('phone', 'phone-1');
    await rig.settle();
    expect(first.commands).toEqual([]);
    expect(first.saved).toEqual([]);
    expect(first.sent.filter(SimulationStateChanged.is)).toEqual([]);
    rig.transfer('first', 'first-2');
    pending.resolve(null);
    await rig.settle();
    expect(first.loads()).toBe(2);
    expect(first.commands).toHaveLength(1);
    expect(rig.errors).toEqual([]);
  } finally {
    connection.dispose();
  }
  expect(rig.clock.pendingOneShotCount()).toBe(0);
});
