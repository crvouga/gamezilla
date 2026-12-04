import { expect, test } from 'bun:test';
import { defineGame } from '@libs/game-session-shared-ts/game-definition';
import { LocalSimulationSession } from '@libs/game-session-shared-ts/simulation-local-session';
import { withSimulationBots } from '@libs/game-simulation-shared-ts/simulation-bots';
import { FixedStepSimulation } from '@libs/game-simulation-shared-ts/simulation-engine';
import { SimulationFailure } from '@libs/game-simulation-shared-ts/simulation-failure';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  createTurnGames,
  type TurnGames,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { continuousRaceGame } from './reference-continuous-game';
import { liveSessionRoom } from './reference-live-session-room';
import { parseSavedReproduction } from './saved-simulation-reproduction';

const original = present(
  continuousRaceGame.registration.simulation,
  'continuousRaceGame.registration.simulation'
);
const definition = defineGame({
  rules: continuousRaceGame.registration.rules,
  simulation: {
    ...original,
    bots: {
      input: (state, side, difficulty, context) =>
        Number(
          present(original.bots, 'original.bots').input(
            state,
            side,
            difficulty,
            context
          )
        ) + (difficulty === 'medium' ? 10 : 20),
    },
    step: (state, inputs, context) => {
      if (
        context.tick === 2 &&
        inputs.some((input) => input.playerId === 'black')
      )
        throw new Error(
          `literal-bot-failure:${JSON.stringify(state)}:${inputs[0]?.value}:${context.random()}`
        );
      return original.step(state, inputs, context);
    },
  },
  capabilities: {
    'vs-human': { localPlayers: true },
    'vs-bot': {
      bots: { difficulties: ['easy', 'medium', 'hard'] },
    },
  },
});

async function captureBotFailure(
  local: LocalSimulationSession,
  errors: readonly unknown[],
  advanceClock: () => void
): Promise<SimulationFailure<unknown, unknown>> {
  await local.flush();
  advanceClock();
  await local.flush();
  advanceClock();
  await local.flush();
  const failure = errors.find((error) => error instanceof SimulationFailure);
  if (!(failure instanceof SimulationFailure))
    throw new Error('No bot failure captured');
  return failure;
}

function replayBotFailure(
  failure: SimulationFailure<unknown, unknown>,
  rules: TurnGames
): void {
  const saved = parseSavedReproduction(
    String(failure.diagnostic['app.error.reproduction'])
  );
  const session = present(saved.session, 'saved simulation session');
  const simulation = present(
    rules.simulation(rules.forPosition(session.position).id),
    'rules.simulation( rules.forPosition(saved.session.position).id )'
  );
  const step = withSimulationBots(
    simulation.step,
    session.bots.map((bot) => ({
      playerId: bot.side,
      input: (state, context) =>
        present(simulation.bots, 'simulation.bots').input(
          state,
          bot.side,
          bot.difficulty,
          context
        ),
    })),
    simulation.parseInput
  );
  const replay = new FixedStepSimulation(
    saved.before.state,
    step,
    saved.options
  );
  replay.restore(saved.before);
  for (const input of saved.inputs) replay.enqueue(input);
  if (!(failure.cause instanceof Error))
    throw new Error('bot failure cause is not an Error');
  expect(() => replay.advanceTicks(1)).toThrow(failure.cause.message);
}

test('a bot failure retains the game and bot recipe needed to replay the same second tick', async () => {
  // regression: simulation-failure-reproduction-loses-bot-context
  const rig = await liveSessionRoom(true, definition);
  const room = await rig.connect('alice');
  present(
    rig.transports.get('alice'),
    "rig.transports.get('alice')"
  ).closeFromServer();
  const errors: unknown[] = [];
  const rules = createTurnGames([definition.registration]);
  const local = new LocalSimulationSession({
    ...rig,
    room,
    owner: 'alice',
    rules,
    createId: () => 'replay-input',
    onError: (error) => errors.push(error),
  });
  try {
    const failure = await captureBotFailure(local, errors, () =>
      rig.clock.advance(17)
    );
    expect(failure.reproduction).toMatchObject({
      before: { tick: 1 },
      inputs: [],
      session: { bots: [{ side: 'black', difficulty: 'medium' }] },
    });
    replayBotFailure(failure, rules);
  } finally {
    local.dispose();
    rig.dispose();
  }
});
