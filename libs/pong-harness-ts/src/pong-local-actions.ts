import { operateCustomGameControls } from '@libs/game-session-harness-ts/custom-game-controls';
import { establishCustomGame } from '@libs/game-session-harness-ts/custom-game-lineup';
import { actorUi, pollUntil, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import {
  type PongLocalOpponent,
  type PongLocalStage,
  pongLocalView,
} from './pong-local-view';
import { PONG_BOARD } from './pong-view';

async function start(s: ProductHarness, actor = 'alice'): Promise<void> {
  await operateCustomGameControls(s, actor, { operation: 'start' });
  await pollUntil(
    s,
    async () =>
      (await pongLocalView(s, actor)).controlledPaddles.length > 0
        ? true
        : null,
    { maxMs: 5000, stepMs: 25, description: 'local Pong controls ready' }
  );
}

export const startLocalPong = scenarioAction({
  name: 'startLocalPong',
  act: start,
});

/** Wait for a real victory while holding human paddles away; a bot uses its own inputs. */
async function finish(s: ProductHarness, actor = 'alice'): Promise<void> {
  await pollUntil(
    s,
    async () => {
      const view = await pongLocalView(s, actor);
      if (view.localStage === 'finished') return true;
      const ui = await actorUi(s, actor);
      try {
        for (const paddle of view.controlledPaddles)
          await ui
            .get(
              `${PONG_BOARD}-${paddle === 'left' ? 'white' : 'black'}-control`
            )
            .input(paddle === 'left' ? '0' : '1000');
      } catch (error) {
        // regression: pong-local-finish-control-gone
        // On a wall clock the point that wins can land between reading the
        // board and holding a paddle: its control goes with the game.
        if ((await pongLocalView(s, actor)).localStage === 'finished')
          return true;
        throw error;
      }
      return null;
    },
    { maxMs: 60_000, stepMs: 100, description: 'the local Pong victory' }
  );
}

export const finishLocalPong = scenarioAction({
  name: 'finishLocalPong',
  act: finish,
});

export const establishPongLocalStage = scenarioAction({
  name: 'establishPongLocalStage',
  act: async (
    s,
    setup: {
      readonly actor?: string;
      readonly opponent: PongLocalOpponent;
      readonly stage: PongLocalStage;
    }
  ) => {
    const actor = setup.actor ?? 'alice';
    await Promise.resolve(
      establishCustomGame.act(s, 'pong', {
        host: actor,
        first: actor,
        second: setup.opponent === 'bot' ? 'bot' : 'local',
        guests: true,
        ready: true,
        active: false,
        configuration: '3',
      })
    );
    if (setup.stage !== 'ready') await start(s, actor);
    if (setup.stage === 'finished') await finish(s, actor);
  },
});

export const PONG_LOCAL_ACTIONS = [
  establishPongLocalStage,
  startLocalPong,
  finishLocalPong,
];
