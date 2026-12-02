// @io-wall-ok clock timers
import { pongConfig } from '@libs/pong-shared-ts/pong-config';
import { pongPositionCodec } from '@libs/pong-shared-ts/pong-game';
import {
  initialPongState,
  type PongState,
  parsePongInput,
} from '@libs/pong-shared-ts/pong-state';
import { createPongStep } from '@libs/pong-shared-ts/pong-step';
import type { GameSimulationControls } from '@pkgs/turn-game-shared-ts/game-presentation';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import type { JSX } from '@solidjs/web';
import { createSignal, onCleanup } from 'solid-js';
import { createPongLiveInputs } from './pong-live-inputs.example';

// A frame owes at most MAX_OWED_MS, and at the fastest tick rate (240 per
// second) that is 61 ticks, so 64 never cuts a catch-up short.
const MAX_OWED_MS = 250;
const MAX_TICKS_PER_FRAME = 64;

type Held = ReturnType<typeof createPongLiveInputs>;

type FrameLoop = {
  readonly active: () => boolean;
  readonly start: () => void;
  readonly cancel: () => void;
};

// Runs `onFrame` on each animation frame until it returns false. Each frame
// requests the next through `loop.next`, so the loop is not a call-stack
// recursion: it is the browser calling back once per frame.
function createFrameLoop(onFrame: (now: number) => boolean): FrameLoop {
  const loop: { next: FrameRequestCallback } = { next: () => undefined };
  let frame: number | undefined;
  loop.next = (now) => {
    frame = undefined;
    if (onFrame(now)) frame = requestAnimationFrame(loop.next);
  };
  return {
    active: () => frame !== undefined,
    start: () => {
      frame = requestAnimationFrame(loop.next);
    },
    cancel: () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
    },
  };
}

function openingRally(config: ReturnType<typeof pongConfig>): PongState {
  return {
    ...initialPongState(config, () => 0),
    phase: 'playing',
    countdown: 0,
    ball: {
      x: config.width / 2,
      y: config.height / 3,
      vx: config.ballSpeed * 0.8,
      vy: config.ballSpeed * 0.6,
    },
    feedback: { walls: 0, paddles: 0, points: 0, serves: 1 },
  };
}

// Steps the rally once per whole tick still owed, and returns the state with
// the time left over for the next frame.
function catchUp(
  from: PongState,
  owedMs: number,
  tickMs: number,
  advance: (state: PongState) => PongState
): { readonly state: PongState; readonly owedMs: number } {
  let state = from;
  let owed = owedMs;
  for (
    let ticks = 0;
    ticks < MAX_TICKS_PER_FRAME &&
    owed >= tickMs &&
    state.phase !== 'completed';
    ticks++
  ) {
    owed -= tickMs;
    state = advance(state);
  }
  return { state, owedMs: owed };
}

function liveControls(
  sides: readonly GameSide[],
  held: Held,
  start: () => void
): GameSimulationControls {
  return {
    sides,
    paused: false,
    stale: false,
    onInput: (side, value) => {
      const input = parsePongInput(value);
      if (!input) throw new Error('Invalid Pong input');
      held.set(side, input);
      start();
    },
    onRelease: held.release,
  };
}

export function PongLiveRally(props: {
  sides: readonly GameSide[];
  children: (
    position: () => string,
    controls: GameSimulationControls,
    checkpoint: () => string
  ) => JSX.Element;
}): JSX.Element {
  const config = pongConfig({ targetScore: 11 });
  const step = createPongStep(config);
  const tickMs = 1000 / config.tickRate;
  let rally: PongState = openingRally(config);
  const initial = pongPositionCodec.encode(rally);
  const [position, setPosition] = createSignal(initial);
  const [checkpoint, setCheckpoint] = createSignal(initial);
  const held = createPongLiveInputs();
  let tick = 0;
  let last = 0;
  let owed = 0;
  const advance = (from: PongState): PongState => {
    tick += 1;
    const inputs = held.sample(tick);
    return step(from, inputs, {
      tick,
      deltaMs: tickMs,
      elapsedMs: tick * tickMs,
      random: () => 0.3,
    });
  };
  const publish = (next: PongState) => {
    if (next === rally) return;
    const encoded = pongPositionCodec.encode(next);
    if (
      next.phase !== rally.phase ||
      next.feedback.points !== rally.feedback.points
    )
      setCheckpoint(encoded);
    rally = next;
    setPosition(encoded);
  };
  const playFrame = (now: number): boolean => {
    owed += Math.min(now - last, MAX_OWED_MS);
    last = now;
    const caught = catchUp(rally, owed, tickMs, advance);
    owed = caught.owedMs;
    publish(caught.state);
    return caught.state.phase !== 'completed';
  };
  const loop = createFrameLoop(playFrame);
  const start = () => {
    if (loop.active()) return;
    last = performance.now();
    loop.start();
  };
  onCleanup(loop.cancel);
  const controls = liveControls(props.sides, held, start);
  return <>{props.children(position, controls, checkpoint)}</>;
}
