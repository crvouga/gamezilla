import { expect, test } from 'bun:test';
import { letTimePass } from '@libs/harness-ts/actions';
import {
  comeBack,
  goAway,
} from '@libs/light-cycles-harness-ts/light-cycles-away';
import { lightCyclesBoardShown } from '@libs/light-cycles-harness-ts/light-cycles-board-view';
import { establishLightCyclesGame } from '@libs/light-cycles-harness-ts/light-cycles-lineup';
import { steerLightCyclesRider } from '@libs/light-cycles-harness-ts/light-cycles-person-steering';
import { reachRoundRiding } from '@libs/light-cycles-harness-ts/light-cycles-riding-actions';
import { openHarness } from './open-light-cycles-harness';

test('Trio host loss keeps Nova informed through resync and allows steering after recovery', async () => {
  await using s = await openHarness({ seed: 1 });
  await s.apply(establishLightCyclesGame, {
    count: 3,
    host: 'alice',
    riders: { Comet: 'alice', Ember: 'bob', Nova: 'carol' },
  });
  await s.apply(reachRoundRiding, 2);
  const before = await s.read(lightCyclesBoardShown, 'carol');
  expect(before.riders[2]).toMatchObject({
    name: 'Nova',
    riding: true,
    steeredHere: true,
  });
  await s.apply(goAway, 'alice');
  await s.apply(goAway, 'bob');
  const paused = await s.read(lightCyclesBoardShown, 'carol');
  expect(paused).toMatchObject({ steering: 'away', live: false, round: 2 });
  expect(paused.overlay).toContain('Reconnecting');
  await s.apply(letTimePass, 2400);
  const waiting = await s.read(lightCyclesBoardShown, 'carol');
  expect(waiting.overlay).toContain('Reconnecting');
  expect(waiting.riders).toEqual(paused.riders);
  expect(waiting.riders[2]).toMatchObject({ riding: true, steeredHere: false });
  await s.apply(comeBack, 'alice');
  await s.apply(comeBack, 'bob');
  const ready = await s.until((room) => lightCyclesBoardShown(room, 'carol'), {
    maxMs: 8000,
    stepMs: 100,
    pred: (board) =>
      board.live && board.round === 3 && board.phase === 'running',
  });
  expect(ready.riders[2]).toMatchObject({
    heading: 'left',
    riding: true,
    steeredHere: true,
  });
  await s.apply(steerLightCyclesRider, {
    rider: 'Nova',
    heading: 'down',
    device: 'carol',
    way: { arrow: 'down' },
  });
  const moved = await s.until((room) => lightCyclesBoardShown(room, 'carol'), {
    maxMs: 4000,
    stepMs: 100,
    pred: (board) =>
      board.phase === 'running' && board.riders[2]?.heading === 'down',
  });
  expect(moved.steering).toBe('riding');
  const confirmed = await s.until(
    (room) => lightCyclesBoardShown(room, 'alice'),
    {
      maxMs: 2000,
      stepMs: 100,
      pred: (board) => board.riders[2]?.heading === 'down',
    }
  );
  expect(confirmed.round).toBe(3);
}, 120000);
