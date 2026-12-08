import {
  type GameLesson,
  type LessonStep,
  practiceBoard,
} from '@libs/how-to-play-client-ts/lesson';
import {
  type LightCyclesRiderCount,
  lightCyclesConfig,
} from '@libs/light-cycles-shared-ts/light-cycles-config';
import { parseLightCyclesInput } from '@libs/light-cycles-shared-ts/light-cycles-input';
import {
  lightCyclesPositionCodec,
  lightCyclesStart,
} from '@libs/light-cycles-shared-ts/light-cycles-position';
import { createLightCyclesStep } from '@libs/light-cycles-shared-ts/light-cycles-step';
import { t } from '@lingui/core/macro';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';

const LightCyclesBoardView = deferredComponent(
  () => import('./light-cycles-board-view'),
  'LightCyclesBoardView'
);

function trainingArena(count: LightCyclesRiderCount) {
  const config = lightCyclesConfig();
  const step = createLightCyclesStep(config);
  const codec = lightCyclesPositionCodec(count);
  const Board = practiceBoard(LightCyclesBoardView, {
    simulationInput: (input) => parseLightCyclesInput(input)?.heading ?? null,
  });
  const initial = () =>
    codec.encode({ ...lightCyclesStart(count, 3), phase: 'running' });
  function turn(position: string, heading: 'up' | 'right' | 'down' | 'left') {
    let state = codec.decode(position);
    if (!state) throw new Error('Invalid practice arena');
    const input = {
      playerId: 'white',
      tick: 1,
      sequence: 1,
      value: { round: state.round, heading },
    };
    for (let tick = 1; tick <= config.movementTicks; tick++) {
      const deltaMs = 1000 / config.tickRate;
      state = step(state, tick === 1 ? [input] : [], {
        tick,
        deltaMs,
        elapsedMs: tick * deltaMs,
        random: () => 0,
      });
    }
    return codec.encode(state);
  }
  return { Board, initial, turn };
}

type PracticeArena = ReturnType<typeof trainingArena>;

function trailStep(arena: PracticeArena): LessonStep {
  return {
    Board: arena.Board,
    initial: arena.initial,
    play: (position, action) =>
      action === 'up' ? arena.turn(position, 'up') : null,
    id: 'leave-a-trail',
    objective: () => t`Make a turn and leave a solid trail.`,
    title: () => t`Leave a trail`,
    explanation: () =>
      t`Riders move continuously and leave a solid light wall behind them. Steering left, right, up, or down changes direction at right angles.`,
    prompt: () =>
      t`Comet is riding right. Turn up with the direction pad or the Up arrow while the arena has focus.`,
    success: () =>
      t`Comet turned and left a solid trail behind. Every rider must avoid it.`,
  };
}

function openSpaceStep(
  arena: PracticeArena,
  initial: () => string
): LessonStep {
  return {
    Board: arena.Board,
    initial,
    play: (position, action) =>
      action === 'right' ? arena.turn(position, 'right') : null,
    id: 'stay-in-open-space',
    objective: () => t`Change direction without crossing your trail.`,
    title: () => t`Stay in open space`,
    explanation: () =>
      t`Crashing into the arena wall, an opponent’s trail, or your own trail eliminates your rider. The last rider still moving wins the round.`,
    prompt: () =>
      t`You cannot reverse into your own trail. Turn right into open ground.`,
    success: () => t`You stayed clear. The last rider moving wins the round.`,
  };
}

function laneStep(arena: PracticeArena, initial: () => string): LessonStep {
  return {
    Board: arena.Board,
    initial,
    play: (position, action) =>
      action === 'down' ? arena.turn(position, 'down') : null,
    id: 'carve-a-lane',
    objective: () => t`Drop into the open lower lane away from your trail.`,
    title: () => t`Carve a lane`,
    explanation: () =>
      t`Claiming large pockets of open floor gives you room to manoeuvre while forcing rivals into tighter corners.`,
    challenge: () =>
      t`Comet is riding right above open space. Turn into the lower half of the arena without crossing your trail.`,
    prompt: () => t`Turn down into the open lane below Comet.`,
    mistakePrompt: (action) =>
      action === 'left'
        ? t`Try again. You cannot reverse straight back into your own trail—turn down instead.`
        : null,
    success: () =>
      t`Clean turn! Claiming open lanes gives you room to outlast every rival.`,
  };
}

function chainStep(arena: PracticeArena, initial: () => string): LessonStep {
  return {
    Board: arena.Board,
    initial,
    play: (position, action, moveIndex) => {
      if (moveIndex === 0 && action === 'down')
        return arena.turn(position, 'down');
      if (moveIndex === 1 && action === 'right')
        return arena.turn(position, 'right');
      return null;
    },
    reachedGoal: (_position, moveCount) => moveCount >= 2,
    id: 'chain-two-turns',
    objective: () => t`Chain two turns in a row to weave through open space.`,
    title: () => t`Chain two turns`,
    explanation: () =>
      t`Planning one turn ahead prevents you from curling back into a closed loop and trapping yourself inside your own trail.`,
    challenge: () =>
      t`Weave forward in two turns: first head down into open space, then sweep right to avoid closing a loop on yourself.`,
    prompt: () => t`Start by turning down into the open lane.`,
    nextPrompt: () =>
      t`Now turn right into open ground—turning left would box you into your own trail.`,
    mistakePrompt: (action, _position, moveCount) =>
      moveCount === 1 && action === 'left'
        ? t`Try again. Turning left closes straight into your own trail—turn right into open space.`
        : null,
    success: () =>
      t`Two crisp turns! Planning one turn ahead keeps you from trapping yourself.`,
  };
}

export function lightCyclesLesson(count: LightCyclesRiderCount): GameLesson {
  const arena = trainingArena(count);
  const afterUp = () => arena.turn(arena.initial(), 'up');
  const afterUpRight = () => arena.turn(afterUp(), 'right');
  return [
    trailStep(arena),
    openSpaceStep(arena, afterUp),
    laneStep(arena, afterUpRight),
    chainStep(arena, afterUpRight),
  ];
}
