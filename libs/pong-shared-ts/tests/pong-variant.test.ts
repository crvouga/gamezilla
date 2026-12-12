import { expect, test } from 'bun:test';
import { pongConfig } from '@libs/pong-shared-ts/pong-config';
import {
  pongPositionCodec as codec,
  pongGameShared,
} from '@libs/pong-shared-ts/pong-game';
import type { PongSide, PongState } from '@libs/pong-shared-ts/pong-state';
import { createPongStep } from '@libs/pong-shared-ts/pong-step';
import { present } from '@pkgs/assert-root-shared-ts/present';

const { rules } = pongGameShared.registration;
const setup = present(rules.configuration, 'configuration');
const step = createPongStep(pongConfig());
const context = (tick: number) => ({
  tick,
  deltaMs: 1000 / 60,
  elapsedMs: (tick * 1000) / 60,
  random: () => 0.3,
});
function configured(...choices: string[]) {
  const position = choices.reduce(
    (pos, choice) => present(setup.apply(pos, choice), choice),
    rules.initial()
  );
  return present(codec.decode(position), 'court');
}

function hit(spin: boolean, direction: -1 | 0 | 1): PongState {
  const initial = configured(spin ? 'returns=spin' : 'returns=classic');
  return step(
    {
      ...initial,
      phase: 'playing',
      countdown: 0,
      ball: { x: 87, y: 400 + direction * 5, vx: -480, vy: 0 },
    },
    [
      {
        playerId: 'left',
        tick: 1,
        sequence: 1,
        value: { kind: 'direction', direction },
      },
    ],
    context(1)
  );
}

function goal(state: PongState, side: PongSide, returns = 0) {
  const variant = present(state.variant, 'variant');
  const sign = side === 'left' ? 1 : -1;
  const next = step(
    {
      ...state,
      phase: 'playing',
      countdown: 0,
      feedback: {
        ...state.feedback,
        serves: state.feedback.serves + 1,
        paddles: state.feedback.paddles + returns,
      },
      variant: {
        ...variant,
        rally: returns,
        best: Math.max(variant.best, returns),
      },
      ball: { x: sign === 1 ? 1209 : -9, y: 80, vx: sign * 480, vy: 0 },
    },
    [],
    context(1)
  );
  return present(codec.decode(codec.encode(next)), 'scored state');
}

test('classic stays byte-compatible and configuration choices compose in either order', () => {
  const original = rules.initial();
  expect(original).not.toContain('variant');
  expect(
    codec.encode(
      configured(
        'returns=spin',
        'scoring=rally',
        'returns=classic',
        'scoring=classic'
      )
    )
  ).toBe(original);
  expect(configured('3', 'returns=spin', 'scoring=deuce')).toEqual(
    configured('scoring=deuce', 'returns=spin', '3')
  );
  for (const bad of [
    '0',
    '100',
    'spin',
    'returns=unknown',
    'scoring=',
    'scoring=rally ',
  ])
    expect(setup.apply(original, bad)).toBeNull();
  expect(setup.apply(codec.encode(hit(true, 1)), 'scoring=rally')).toBeNull();
});

test('only motion at contact bends the next flight, symmetrically and at constant speed', () => {
  const down = hit(true, 1);
  const up = hit(true, -1);
  expect(down.variant?.curve).toBe(1);
  expect(up.variant?.curve).toBe(-1);
  expect(hit(true, 0).variant?.curve).toBe(0);
  const flight = step(down, [], context(2)).ball;
  expect(flight.vy).toBeGreaterThan(0);
  expect(step(up, [], context(2)).ball.vy).toBeCloseTo(-flight.vy);
  expect(Math.hypot(flight.vx, flight.vy)).toBeCloseTo(516);
  expect(step(hit(false, 1), [], context(2)).ball.vy).toBe(0);
});

test('a bank mirrors spin and checkpoint replay reproduces each tick', () => {
  const bank = step(
    { ...hit(true, 1), ball: { x: 600, y: 789, vx: 480, vy: 240 } },
    [],
    context(2)
  );
  expect(bank.variant?.curve).toBe(-1);
  let authority = bank;
  let restored = present(codec.decode(codec.encode(bank)), 'restored');
  for (let tick = 3; tick <= 540; tick++) {
    authority = step(authority, [], context(tick));
    restored = step(restored, [], context(tick));
    expect(codec.encode(restored)).toBe(codec.encode(authority));
  }
});

test('rally stakes rise, reset on serve and award one scoring event even past target', () => {
  const start = configured('5', 'scoring=rally', 'returns=spin');
  const one = goal(start, 'right', 1);
  const two = goal(one, 'left', 2);
  const waiting = goal(two, 'left', 3);
  expect(waiting.score).toEqual({ left: 4, right: 1 });
  expect(
    step({ ...waiting, countdown: 1 }, [], context(2)).variant
  ).toMatchObject({ rally: 0, best: 3, curve: 0 });
  const end = goal(waiting, 'left', 4);
  expect(end.score.left).toBe(7);
  expect(end.feedback.points).toBe(4);
  expect(end.winner).toBe('left');
  expect(setup.restart(codec.encode(end))).toBe(codec.encode(start));
});

test('deuce alternates advantage, wins by two and caps at five beyond the target', () => {
  let tied = configured('2', 'scoring=deuce');
  for (let i = 0; i < 6; i++) {
    const ahead = goal(tied, 'left');
    expect(ahead.winner).toBeNull();
    expect(goal(ahead, 'left').winner).toBe('left');
    tied = goal(ahead, 'right');
    expect(tied.winner).toBeNull();
  }
  expect(goal(tied, 'right').winner).toBe('right');
});

test('reject malformed variant checkpoints and impossible totals', () => {
  const start = configured('scoring=rally');
  for (const patch of [
    { spin: 1 },
    { curve: 2 },
    { curve: 0.2 },
    { rally: 1 },
    { best: 42 },
    { extra: true },
    { scoring: 'invalid' },
  ]) {
    expect(
      codec.decode(
        'pong:' +
          JSON.stringify({ ...start, variant: { ...start.variant, ...patch } })
      )
    ).toBeNull();
  }
  expect(() =>
    codec.encode({ ...start, score: { left: 3, right: 0 } })
  ).toThrow();
});

test('only the current spin server can launch once, without steering either paddle', () => {
  const state = configured('returns=spin');
  const server = state.servingToward === 'left' ? 'right' : 'left';
  const tap = (playerId: string, point = 0) => ({
    playerId,
    tick: 1,
    sequence: 1,
    value: { kind: 'serve' as const, point },
  });
  for (const input of [tap(state.servingToward), tap(server, 1)])
    expect(step(state, [input], context(1)).phase).toBe('countdown');
  const launched = step(state, [tap(server), tap(server)], context(1));
  expect(launched.phase).toBe('playing');
  expect(launched.feedback.serves).toBe(1);
  expect(launched.paddles).toEqual(state.paddles);
  expect(codec.decode(codec.encode(launched))).toEqual(launched);
  const next = goal(launched, server);
  expect(step(next, [tap(server)], context(2)).phase).toBe('countdown');
  expect(step(configured(), [tap(server)], context(1)).phase).toBe('countdown');
});
