import { expect, test } from 'bun:test';
import { LocalSimulationSession } from '@libs/game-session-shared-ts/simulation-local-session';
import { SimulationStateChanged } from '@libs/game-simulation-shared-ts/simulation-messages';
import {
  SpaceDeviceControlAttr,
  UseSpaceDevice,
} from '@libs/spaces-shared-ts/space-device-control';
import { createTurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { continuousRaceGame } from './reference-continuous-game';
import { liveSessionRoom } from './reference-live-session-room';
import { requestLocalState } from './reference-local-persistence';
import { requestState } from './reference-simulation-room';

test('a local relay switches source on explicit transfer while both owner devices remain connected', async () => {
  const rig = await liveSessionRoom('players');
  const first = await rig.connect('alice');
  const phone = await rig.connect('alice', undefined, 'alice-phone');
  const errors: unknown[] = [];
  const token = SpaceDeviceControlAttr.controls.from(first.getSnapshot())[
    'alice'
  ]?.token;
  const local = ownedSession(rig, first, token, errors);
  const forward = local.subscribe((message) => first.sendSignal(message));
  try {
    await local.flush();
    rig.clock.advance(50);
    await local.flush();
    await rig.settle();
    const before = await requestLocalState(local);
    await rig.settle();
    phone.dispatch(
      UseSpaceDevice({ clientId: 'alice-phone', expectedToken: token ?? null })
    );
    await rig.settle();
    expect(local.isReady()).toBe(false);
    expect(await requestState(phone)).toMatchObject({
      state: before.state,
      tick: before.tick,
    });
    const replacement = { ...before, revision: 1, tick: before.tick + 1 };
    phone.sendSignal(SimulationStateChanged(replacement));
    await rig.settle();
    expect(await requestState(first)).toMatchObject({
      epoch: before.epoch,
      tick: replacement.tick,
      paused: false,
    });
    first.sendSignal(
      SimulationStateChanged({
        ...before,
        revision: 100,
        tick: before.tick + 2,
      })
    );
    await rig.settle();
    expect(await requestState(phone)).toMatchObject({ tick: replacement.tick });
    expect(errors).toEqual([]);
    expect(rig.errors).toEqual([
      expect.objectContaining({
        reason: 'this device no longer controls the space',
      }),
    ]);
  } finally {
    forward();
    local.dispose();
    rig.dispose();
  }
});

function ownedSession(
  rig: Awaited<ReturnType<typeof liveSessionRoom>>,
  first: Awaited<ReturnType<typeof rig.connect>>,
  token: string | undefined,
  errors: unknown[]
) {
  return new LocalSimulationSession({
    ...rig,
    room: first,
    owner: 'alice',
    rules: createTurnGames([continuousRaceGame.registration]),
    createId: () => 'local-input',
    onError: (error) => {
      errors.push(error);
    },
    ownsControl: () =>
      SpaceDeviceControlAttr.controls.from(first.getSnapshot())['alice']
        ?.token === token,
  });
}
