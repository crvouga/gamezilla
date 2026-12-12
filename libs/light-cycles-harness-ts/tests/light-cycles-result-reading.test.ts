import { expect, test } from 'bun:test';
import { stayAwayInRound } from '@libs/light-cycles-harness-ts/light-cycles-away';
import { establishLightCyclesGame } from '@libs/light-cycles-harness-ts/light-cycles-lineup';
import {
  arenaShown,
  bannersShown,
} from '@libs/light-cycles-harness-ts/light-cycles-reads';
import {
  endCountdown,
  reachRoundCountdown,
  winRound,
} from '@libs/light-cycles-harness-ts/light-cycles-riding-actions';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { openHarness } from './open-light-cycles-harness';

// regression: light-cycles-result-read-from-empty-overlay
test('seed 1 reads Nova winning round three after Alice and Bob sit out', async () => {
  await using s = await openHarness({ seed: 1 });
  await s.apply(establishLightCyclesGame, {
    count: 3,
    host: 'carol',
    riders: { Comet: 'alice', Ember: 'bob', Nova: 'carol' },
  });
  await s.apply(stayAwayInRound, ['alice', 'bob'], 2);
  await s.apply(reachRoundCountdown, 3);
  expect(await s.read(arenaShown)).toMatchObject({
    round: 3,
    phase: 'countdown',
  });
  await s.apply(endCountdown);
  const banners = await s.until(bannersShown, {
    maxMs: 2000,
    pred: (shown) =>
      shown.length === 1 &&
      present(shown[0], 'shown[0]').startsWith('Nova wins the round.'),
  });
  expect(banners[0]).toStartWith('Nova wins the round.');
}, 60_000);

// regression: light-cycles-win-round-after-countdown
test('Comet can win the first Duel round when the countdown has already ended', async () => {
  await using s = await openHarness({ seed: 1 });
  await s.apply(establishLightCyclesGame, {
    count: 2,
    riders: { Comet: 'alice', Ember: 'bob' },
  });
  await s.apply(endCountdown);
  await s.apply(winRound, 'Comet', 1);
  const arena = await s.read(arenaShown);
  expect(arena).toMatchObject({ round: 1, phase: 'round-over' });
  expect(arena.riders.find((rider) => rider.name === 'Comet')?.score).toBe(1);
}, 60_000);
