import { expect, test } from 'bun:test';
import { readGameSessionScreen } from '@libs/game-session-harness-ts/game-session-screen';
import { attemptGameSession } from '@libs/game-session-harness-ts/game-session-ui';
import {
  establishLightCyclesGame,
  startLightCyclesGame,
} from '@libs/light-cycles-harness-ts/light-cycles-lineup';
import { openHarness } from './open-light-cycles-harness';

test('two devices carry the agreed course and overtime into the live match', async () => {
  await using room = await openHarness();
  await room.apply(establishLightCyclesGame, {
    count: 2,
    riders: { Comet: 'alice', Ember: 'bob' },
  });
  for (const choice of ['circuit', 'gates', 'overtime'])
    await room.apply(attemptGameSession, 'alice', {
      operation: 'rules',
      choice,
    });
  await room.apply(startLightCyclesGame);
  for (const person of ['alice', 'bob']) {
    const screen = await room.read(readGameSessionScreen, person);
    expect(screen?.current?.status).toBe('active');
    expect(screen?.position).toStartWith('light-cycles:L2BO;');
  }
}, 120_000);
