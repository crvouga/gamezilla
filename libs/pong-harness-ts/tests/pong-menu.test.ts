import { expect, test } from 'bun:test';
import { readGameSessionScreen } from '@libs/game-session-harness-ts/game-session-screen';
import { configureGameSessionChoice } from '@libs/game-session-harness-ts/game-session-ui';
import {
  partition,
  restartApp,
  restoreActorConnection,
} from '@libs/harness-ts/actions';
import {
  beginLocalPong,
  establishLocalPong,
  finishPongCountdown,
  winPongPoint,
} from '@libs/pong-harness-ts/pong-actions';
import {
  establishPongLocalStage,
  finishLocalPong,
  startLocalPong,
} from '@libs/pong-harness-ts/pong-local-actions';
import { prepareLocalPongViewer } from '@libs/pong-harness-ts/pong-local-courts';
import { joinSharedPong } from '@libs/pong-harness-ts/pong-shared-actions';
import {
  pongActivity,
  pongScoreboard,
  pongView,
} from '@libs/pong-harness-ts/pong-view';
import { openHarness } from './open-pong-harness';

test('a simulation-only registration reaches the shared game-session choices', async () => {
  // regression: simulation-client-catalog-dropped-registration
  await using s = await openHarness();
  await s.apply(establishLocalPong, false);
  expect((await s.read(readGameSessionScreen, 'alice'))?.current?.status).toBe(
    'configuring'
  );
});

// regression: finished-local-pong-fixture-runs-past-victory-budget
test('the finished local Pong fixture plays a deciding point against Bob', async () => {
  await using s = await openHarness({ seed: 1 });
  await s.apply(establishPongLocalStage, {
    actor: 'alice',
    opponent: 'person',
    stage: 'finished',
  });
  const court = await s.read(pongView);
  expect(court.stage).toBe('finished');
  expect(Math.max(court.score.left, court.score.right)).toBe(1);
}, 60_000);

// regression: pong-local-finish-after-reconnect
test('the reconnected full match with seed 6 reaches a winning score', async () => {
  await using s = await openHarness({ seed: 6 });
  await s.apply(establishPongLocalStage, {
    opponent: 'person',
    stage: 'ready',
  });
  await s.apply(prepareLocalPongViewer);
  await s.apply(joinSharedPong);
  await s.apply(restartApp, 'alice');
  await s.apply(startLocalPong);
  await s.apply(partition, 'alice');
  await s.apply(restoreActorConnection, 'alice');
  await s.apply(finishLocalPong);
  const court = await s.read(pongView);
  expect(court.stage).toBe('finished');
  expect(Math.max(court.score.left, court.score.right)).toBe(11);
}, 60_000);

// regression: pong-scoring-reopen-after-serve
test('reopening immediately after the serve preserves a one-point match', async () => {
  await using s = await openHarness();
  await s.apply(establishLocalPong, true, 1);
  await s.apply(finishPongCountdown);
  await s.apply(restartApp, 'alice');
  expect(await s.read(pongScoreboard)).toMatchObject({
    stage: 'playing',
    targetScore: 1,
    score: { left: 0, right: 0 },
  });
  await s.apply(winPongPoint, 'right');
  await s.advanceTime(5000);
  expect(await s.read(pongScoreboard)).toMatchObject({
    stage: 'finished',
    score: { left: 0, right: 1 },
    winner: 'right',
  });
}, 60_000);

test('a configured spin match keeps its rules and target after the app reopens', async () => {
  await using s = await openHarness();
  await s.apply(establishLocalPong, false, 3);
  for (const choice of ['returns=spin', 'scoring=deuce']) {
    await s.apply(configureGameSessionChoice, 'alice', {
      operation: 'rules',
      choice,
    });
  }
  await s.apply(beginLocalPong, 3);
  await s.apply(finishPongCountdown);
  await s.apply(restartApp, 'alice');
  expect((await s.read(pongScoreboard)).targetScore).toBe(3);
  const display = await s.read(pongActivity);
  expect(display).toContain('Spin');
  expect(display).toContain('Cap 8');
}, 60000);
