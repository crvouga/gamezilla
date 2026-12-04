import { expect, test } from 'bun:test';
import { SubmitSimulationInput } from '@libs/game-simulation-shared-ts/simulation-messages';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { arenaCodec, arenaGame } from './reference-arena-game';
import { liveSessionRoom } from './reference-live-session-room';
import { requestState } from './reference-simulation-room';

test("a continuing arena keeps running for everyone when the space's host is the one who drops", async () => {
  // regression: simulation-host-absence-retires-everyone
  const rig = await liveSessionRoom(false, arenaGame);
  try {
    const alice = await rig.connect('alice');
    const bob = await rig.connect('bob');
    await rig.connect('carol');
    await rig.advance(2);
    present(
      rig.transports.get('alice'),
      "rig.transports.get('alice')"
    ).closeFromServer();
    await rig.settle();
    expect(rig.current().execution).toMatchObject({
      phase: 'running',
      missing: ['white'],
    });
    const snapshot = await requestState(bob);
    bob.sendSignal(
      SubmitSimulationInput({
        version: 1,
        epoch: snapshot.epoch,
        playerId: 'black',
        sequence: 1,
        tick: snapshot.tick,
        value: { round: 1, turn: 'right' },
      })
    );
    await rig.settle();
    await rig.advance(12);
    const during = present(
      arenaCodec.decode((await requestState(bob)).state),
      'arenaCodec.decode((await requestState(bob)).state)'
    );
    expect(during.retired).toEqual(['white']);
    expect(during.log.some((entry) => entry.endsWith(':black:1:right'))).toBe(
      true
    );
    expect(rig.current().status).toBe('active');
    expect(rig.errors).toEqual([]);
    void alice;
  } finally {
    rig.dispose();
  }
});
