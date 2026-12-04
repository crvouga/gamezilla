import { expect, test } from 'bun:test';
import { GameSessionsAttr } from '@libs/game-session-shared-ts/game-session-state';
import { LocalSimulationSession } from '@libs/game-session-shared-ts/simulation-local-session';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { createTurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { continuousRaceGame } from './reference-continuous-game';
import { liveSessionRoom } from './reference-live-session-room';

// regression: simulation-local-refusal-reason
test('a refused choice in a game against bots on this device names why it was refused', async () => {
  const rig = await liveSessionRoom(true);
  const alice = await rig.connect('alice');
  const errors: unknown[] = [];
  let next = 0;
  const local = new LocalSimulationSession({
    room: alice,
    owner: 'alice',
    rules: createTurnGames([continuousRaceGame.registration]),
    ...rig,
    createId: () => `local-${++next}`,
    onError: (error) => errors.push(error),
  });
  try {
    await local.flush();
    const game = present(
      GameSessionsAttr.from(alice.getSnapshot()).current,
      'GameSessionsAttr.from(alice.getSnapshot()).current'
    );
    const refused = await local
      .choose({ operation: 'swap', gameId: game.id, revision: game.revision })
      .then(
        () => '',
        (error: unknown) => (error instanceof Error ? error.message : '')
      );
    expect(refused).toBe('already started');
    expect(errors).toEqual([]);
  } finally {
    local.dispose();
    rig.dispose();
  }
});
