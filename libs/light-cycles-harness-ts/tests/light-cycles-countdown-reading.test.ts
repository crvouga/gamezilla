import { expect, test } from 'bun:test';
import { establishLightCyclesGame } from '@libs/light-cycles-harness-ts/light-cycles-lineup';
import { arenaShown } from '@libs/light-cycles-harness-ts/light-cycles-reads';
import { reachRoundCountdown } from '@libs/light-cycles-harness-ts/light-cycles-riding-actions';
import { openHarness } from './open-light-cycles-harness';

// regression: light-cycles-countdown-read-before-arena-live
test('a Duel that has just started shows its first round counting down from 3', async () => {
  await using s = await openHarness('light-cycles-countdown-reading', {
    seed: 1,
  });
  await s.apply(establishLightCyclesGame, {
    count: 2,
    riders: { Comet: 'alice', Ember: 'bob' },
  });
  await s.apply(reachRoundCountdown, 1);
  const board = await s.read(arenaShown);
  expect(board).toMatchObject({ round: 1, phase: 'countdown', live: true });
  expect(board.overlay).toStartWith('3');
}, 60_000);
