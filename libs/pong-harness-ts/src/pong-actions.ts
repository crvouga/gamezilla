import { establishGameSession } from '@libs/game-session-harness-ts/game-session-lineup';
import { configureGameSession } from '@libs/game-session-harness-ts/game-session-ui';
import {
  actorUi,
  type PollHarness,
  pollUntil,
  scenarioAction,
} from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { pongGuidance } from './pong-guidance';
import { holdPaddleUnlessFinished } from './pong-local-actions';
import {
  PONG_BOARD,
  type PongPaddle,
  type PongPlayUi,
  pongScoreboard,
  readPongCourt,
  readPongScoreboard,
} from './pong-view';

export const establishLocalPong = scenarioAction({
  name: 'establishLocalPong',
  act: (s, active: boolean = true, targetScore: number = 2) =>
    establishGameSession.act(s, 'pong', {
      host: 'alice',
      first: 'alice',
      second: 'local',
      guests: true,
      active,
      ready: active,
      configuration: String(targetScore),
    }),
});

async function begin(s: ProductHarness, targetScore = 2): Promise<void> {
  await configureGameSession(s, 'alice', {
    operation: 'rules',
    choice: String(targetScore),
  });
  await configureGameSession(s, 'alice', { operation: 'ready' });
  await configureGameSession(s, 'alice', { operation: 'start' });
}

export const beginLocalPong = scenarioAction({
  name: 'beginLocalPong',
  act: begin,
});

async function countdown(s: ProductHarness): Promise<void> {
  await pollUntil(
    s,
    async () => {
      const stage = (await pongScoreboard(s)).stage;
      if (stage === 'playing') return true;
      if (stage === 'countdown') await positionPaddles(s, 500, 500);
      return null;
    },
    {
      maxMs: 5000,
      stepMs: 25,
      description: 'the Pong serve',
    }
  );
}

export const finishPongCountdown = scenarioAction({
  name: 'finishPongCountdown',
  act: countdown,
});

async function positionPaddles(
  s: ProductHarness,
  left: number,
  right: number
): Promise<void> {
  const ui = await actorUi(s, 'alice');
  await ui.get(`${PONG_BOARD}-white-control`).input(String(left));
  await ui.get(`${PONG_BOARD}-black-control`).input(String(right));
}

async function guidePaddles(
  ui: PongPlayUi,
  left: number,
  right: number
): Promise<void> {
  const finished = async () =>
    (await readPongScoreboard(ui, PONG_BOARD)).stage === 'finished';
  for (const [side, value] of [
    ['white', left],
    ['black', right],
  ] as const) {
    const held = await holdPaddleUnlessFinished(
      ui.get(`${PONG_BOARD}-${side}-control`),
      String(value),
      finished
    );
    if (held === 'finished') return;
  }
}

export async function playPongPoint(
  s: PollHarness,
  ui: PongPlayUi,
  paddle: PongPaddle
): Promise<void> {
  const initial = await readPongCourt(ui, PONG_BOARD);
  const before = initial.score;
  let previous = initial.ball;
  await pollUntil(
    s,
    async () => {
      const next = await readPongCourt(ui, PONG_BOARD);
      if (next.score.left !== before.left || next.score.right !== before.right)
        return true;
      const targets = pongGuidance(next, previous, paddle);
      await guidePaddles(ui, targets.left, targets.right);
      previous = next.ball;
      return null;
    },
    { maxMs: 30_000, stepMs: 50, description: `a Pong point for ${paddle}` }
  );
}

async function winPoint(s: ProductHarness, paddle: PongPaddle): Promise<void> {
  await playPongPoint(s, await actorUi(s, 'alice'), paddle);
}

export const winPongPoint = scenarioAction({
  name: 'winPongPoint',
  act: winPoint,
});

type PongScoreSetup = {
  readonly left: number;
  readonly right: number;
  readonly targetScore: number;
  readonly playing?: boolean;
};

export const arrangePongScore = scenarioAction({
  name: 'arrangePongScore',
  act: async (s, setup: PongScoreSetup) => {
    await begin(s, setup.targetScore);
    for (const [side, points] of [
      ['left', setup.left],
      ['right', setup.right],
    ] as const) {
      for (let point = 0; point < points; point++) {
        await countdown(s);
        await winPoint(s, side);
      }
    }
    if (setup.playing === true) await countdown(s);
  },
});

export const PONG_ACTIONS = [
  establishLocalPong,
  beginLocalPong,
  finishPongCountdown,
  winPongPoint,
  arrangePongScore,
];
