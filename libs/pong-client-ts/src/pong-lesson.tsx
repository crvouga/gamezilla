import {
  type GameLesson,
  practiceBoard,
} from '@libs/how-to-play-client-ts/lesson';
import { pongConfig } from '@libs/pong-shared-ts/pong-config';
import { pongPositionCodec } from '@libs/pong-shared-ts/pong-game';
import {
  initialPongState,
  parsePongInput,
} from '@libs/pong-shared-ts/pong-state';
import { createPongStep } from '@libs/pong-shared-ts/pong-step';
import { freshVariant } from '@libs/pong-shared-ts/pong-variant';
import { t } from '@lingui/core/macro';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';

const PongBoard = deferredComponent(() => import('./pong-board'), 'PongBoard');

const config = pongConfig();
const step = createPongStep(config);
const Board = practiceBoard(PongBoard, {
  simulationInput: (value) => {
    const input = parsePongInput(value);
    return input === null ||
      (input.kind === 'direction' && input.direction === 0)
      ? null
      : JSON.stringify(input);
  },
});

function incoming(ball: { x: number; y: number; vx: number; vy: number }) {
  return pongPositionCodec.encode({
    ...initialPongState(config, () => 0),
    phase: 'playing',
    countdown: 0,
    ball,
  });
}

function returnBall(position: string, action: string) {
  let court = pongPositionCodec.decode(position);
  const input = parsePongInput(JSON.parse(action));
  if (!court || !input) return null;
  const deltaMs = 1000 / config.tickRate;
  for (let tick = 1; tick <= 36; tick++) {
    court = step(
      court,
      [{ playerId: 'left', tick, sequence: tick, value: input }],
      { tick, deltaMs, elapsedMs: tick * deltaMs, random: () => 0 }
    );
    if (court.feedback.paddles > 0) return pongPositionCodec.encode(court);
    if (court.phase !== 'playing') break;
  }
  return null;
}

function spinDrill() {
  return pongPositionCodec.encode({
    ...initialPongState(config, () => 0),
    variant: freshVariant({ spin: true, scoring: 'classic' }),
    phase: 'playing',
    countdown: 0,
    ball: { x: 163, y: 300, vx: -480, vy: 0 },
  });
}

function bendUp(position: string, action: string) {
  const returned = returnBall(position, action);
  if (!returned) return null;
  let state = pongPositionCodec.decode(returned);
  if (!state || (state.variant?.curve ?? 0) >= 0) return null;
  const deltaMs = 1000 / config.tickRate;
  for (let tick = 11; tick <= 35; tick++) {
    state = step(state, [], {
      tick,
      deltaMs,
      elapsedMs: tick * deltaMs,
      random: () => 0,
    });
  }
  return pongPositionCodec.encode(state);
}

export const pongLesson: GameLesson = [
  {
    Board,
    initial: () => incoming({ x: 160, y: 290, vx: -480, vy: 0 }),
    play: returnBall,
    id: 'return-a-high-ball',
    objective: () => t`Meet an incoming ball above your paddle.`,
    title: () => t`Return a high ball`,
    explanation: () =>
      t`Slide your paddle vertically along your side of the court to deflect incoming shots back across the net before they pass behind you.`,
    prompt: () =>
      t`Return the high ball. Steer the left paddle up with the Up arrow or drag up on the court.`,
    success: () => t`Your paddle sent the ball back across the court.`,
  },
  {
    Board,
    initial: () => incoming({ x: 160, y: 510, vx: -480, vy: 0 }),
    play: returnBall,
    id: 'return-a-low-ball',
    objective: () => t`Track a return on the lower half of the court.`,
    title: () => t`Return a low ball`,
    explanation: () =>
      t`Every ball that slips past a paddle awards a point to the other side. Staying aligned with the ball’s path keeps rallies alive.`,
    prompt: () =>
      t`This ball is coming in low. Steer the left paddle down to meet it.`,
    success: () =>
      t`Another return. A ball that passes the opposing paddle scores a point.`,
  },
  {
    Board,
    initial: () => incoming({ x: 180, y: 420, vx: -480, vy: 360 }),
    play: returnBall,
    id: 'read-an-angled-shot',
    objective: () => t`Anticipate where a diving angled shot will arrive.`,
    title: () => t`Read an angled shot`,
    explanation: () =>
      t`Balls travel in straight lines across the open court, so moving early toward where the ball’s angle meets your baseline lets you catch fast diagonal shots.`,
    challenge: () =>
      t`The ball is diving sharply toward the lower half of your side. Move your paddle to intercept it.`,
    prompt: () =>
      t`Steer down with the Down arrow or drag down to catch the diving shot.`,
    success: () =>
      t`Great read! Anticipating the ball’s angle early lets you reach fast corner shots.`,
  },
  {
    Board,
    initial: () => incoming({ x: 240, y: 120, vx: -480, vy: -800 }),
    play: returnBall,
    id: 'intercept-a-bank-shot',
    objective: () => t`Track a shot banking off the top wall.`,
    title: () => t`Intercept a bank shot`,
    explanation: () =>
      t`The top and bottom walls reflect the ball like a mirror, flipping its vertical direction while keeping its horizontal speed steady.`,
    challenge: () =>
      t`This shot is banking off the top wall at a steep angle. Move your paddle to meet the rebound.`,
    prompt: () =>
      t`Steer up with the Up arrow or drag up to intercept the ball high after it bounces off the top wall.`,
    success: () =>
      t`Bank shot returned! Walls preserve horizontal speed and flip vertical direction.`,
  },
  {
    Board,
    initial: spinDrill,
    play: bendUp,
    id: 'bend-a-return',
    objective: () => t`Bend a return upward in Spin mode.`,
    title: () => t`Add spin`,
    explanation: () =>
      t`Choose Spin under Returns. Moving at contact bends the flight in the direction of your paddle. A stationary paddle removes spin.`,
    prompt: () =>
      t`Sweep up through the ball with W, the Up arrow or a drag toward the top edge.`,
    success: () =>
      t`The upward sweep curved your return. A wall reverses the bend.`,
  },
];
