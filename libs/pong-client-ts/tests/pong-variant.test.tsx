import { expect, test } from 'bun:test';
import { pongFrame } from '@libs/pong-client-ts/pong-frame';
import { pongLesson } from '@libs/pong-client-ts/pong-lesson';
import { pongStatus } from '@libs/pong-client-ts/pong-status';
import {
  pongGameShared,
  pongPositionCodec,
} from '@libs/pong-shared-ts/pong-game';

test('host option encodings compose and survive restart', () => {
  const rules = pongGameShared.registration.rules;
  const setup = rules.configuration;
  if (!setup) throw new Error('Missing setup');
  let position = rules.initial();
  for (const option of pongFrame.options) {
    const choice =
      option.kind === 'count'
        ? option.encode(12)
        : option.encode(option.id === 'returns' ? 'spin' : 'rally');
    const next = setup.apply(position, choice);
    if (!next) throw new Error(choice);
    position = next;
  }
  const saved = setup.restart(position);
  expect(pongFrame.options.map((group) => group.read(saved))).toEqual([
    12,
    'spin',
    'rally',
  ]);
  const state = pongPositionCodec.decode(saved);
  if (!state) throw new Error('Invalid position');
  expect(pongStatus(state, undefined)).toContain('4 returns');
});

test('the spin lesson requires a moving upward return and shows the curved flight', () => {
  const drill = pongLesson.find((one) => one.id === 'bend-a-return');
  if (!drill) throw new Error('Missing spin lesson');
  const play = (target: number) =>
    drill.play(drill.initial(), JSON.stringify({ kind: 'target', target }), 0);
  expect(play(0.42)).toBeNull();
  const returned = pongPositionCodec.decode(play(0.1) ?? '');
  expect(returned?.variant?.curve).toBe(-1);
  expect(returned?.ball.vy).toBeLessThan(0);
  expect(returned?.ball.y).toBeLessThan(300);
});
