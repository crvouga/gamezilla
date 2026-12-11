import { expect, test } from 'bun:test';
import {
  LocalSimulationRecovery,
  savedLocalSimulationRecovery,
} from '@libs/game-session-shared-ts/simulation-local-recovery';
import { LocalSimulationSession } from '@libs/game-session-shared-ts/simulation-local-session';
import { RecoverSimulation } from '@libs/game-session-shared-ts/simulation-recovery';
import { SpaceDeviceControlAttr } from '@libs/spaces-shared-ts/space-device-control';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { createTurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { continuousRaceGame } from './reference-continuous-game';
import { liveSessionRoom } from './reference-live-session-room';

test('private frames are recoverable only under the ownership token that saved them', async () => {
  const rig = await liveSessionRoom('players');
  const room = await rig.connect('alice');
  const token = present(
    SpaceDeviceControlAttr.controls.from(room.getSnapshot())['alice']?.token,
    'controller token'
  );
  const local = new LocalSimulationSession({
    ...rig,
    room,
    owner: 'alice',
    rules: createTurnGames([continuousRaceGame.registration]),
    createId: () => 'local-input',
    onError: (error) => {
      throw error;
    },
    controlToken: token,
    ownsControl: () => true,
  });
  try {
    await local.flush();
    rig.clock.advance(50);
    await local.flush();
    const saved = present(
      await room.loadLiveCheckpoint(),
      'private checkpoint'
    ).payload;
    expect(LocalSimulationRecovery.is(saved)).toBe(true);
    expect(
      savedLocalSimulationRecovery(saved, 'new-controller-token')
    ).toBeNull();
    const recovered = present(
      savedLocalSimulationRecovery(saved, token),
      'owned checkpoint'
    );
    expect(RecoverSimulation.is(recovered)).toBe(true);
    expect(savedLocalSimulationRecovery(recovered, token)).toBeNull();
  } finally {
    local.dispose();
    rig.dispose();
  }
});
