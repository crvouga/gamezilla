import { describe, expect, test } from 'bun:test';
import { PONG_CONFIG } from '@libs/pong-shared-ts/pong-config';
import { pongCues } from '@libs/pong-shared-ts/pong-cues';
import { pongPositionCodec } from '@libs/pong-shared-ts/pong-game';
import type { PongState } from '@libs/pong-shared-ts/pong-state';
import type {
  GameCueMover,
  TableCue,
} from '@pkgs/turn-game-shared-ts/game-cue';

const MOVERS: readonly GameCueMover[] = ['viewer', 'opponent', 'watcher'];

const idle = { kind: 'direction', direction: 0 } as const;
const paddle = { y: 400, input: idle, inputTick: 0 };
const centre = { x: PONG_CONFIG.width / 2, y: PONG_CONFIG.height / 2 };

const rally = (
  feedback: Partial<PongState['feedback']> = {},
  ball: Partial<PongState['ball']> = {}
): PongState => ({
  targetScore: 5,
  phase: 'playing',
  countdown: 0,
  servingToward: 'right',
  paddles: { left: paddle, right: paddle },
  ball: { ...centre, vx: PONG_CONFIG.ballSpeed, vy: 0, ...ball },
  score: { left: 0, right: 0 },
  winner: null,
  feedback: { walls: 0, paddles: 0, points: 0, serves: 1, ...feedback },
});

const afterPoint: PongState = {
  ...rally({ points: 1, serves: 1 }),
  phase: 'countdown',
  countdown: PONG_CONFIG.serveTicks,
  ball: { ...centre, vx: 0, vy: 0 },
  score: { left: 1, right: 0 },
  servingToward: 'left',
};

const waitingToServe: PongState = {
  ...afterPoint,
  feedback: { walls: 0, paddles: 0, points: 1, serves: 1 },
};

const served: PongState = {
  ...rally({ points: 1, serves: 2 }),
  score: { left: 1, right: 0 },
};

const TRANSITIONS: readonly {
  readonly name: string;
  readonly before: PongState;
  readonly after: PongState;
  readonly cues: readonly TableCue[];
}[] = [
  {
    name: 'a paddle hit',
    before: rally(),
    after: rally({ paddles: 1 }),
    cues: ['bounce-paddle'],
  },
  {
    name: 'a wall bounce',
    before: rally({ paddles: 2 }),
    after: rally({ paddles: 2, walls: 1 }),
    cues: ['bounce-wall'],
  },
  {
    name: 'a paddle hit and a wall bounce between two positions',
    before: rally(),
    after: rally({ paddles: 1, walls: 2 }),
    cues: ['bounce-paddle', 'bounce-wall'],
  },
  {
    name: 'a point scored',
    before: rally({ paddles: 1 }),
    after: { ...afterPoint, feedback: { ...afterPoint.feedback, paddles: 1 } },
    cues: ['point'],
  },
  {
    name: 'a serve',
    before: waitingToServe,
    after: served,
    cues: ['serve'],
  },
  {
    name: 'a point scored on a ball bounced off a wall',
    before: rally({ walls: 1 }),
    after: { ...afterPoint, feedback: { ...afterPoint.feedback, walls: 2 } },
    cues: ['bounce-wall', 'point'],
  },
];

describe('pong cues', () => {
  for (const mover of MOVERS)
    for (const { name, before, after, cues } of TRANSITIONS)
      test(`${name} is heard by the ${mover}`, () => {
        expect(
          pongCues({
            before: pongPositionCodec.encode(before),
            after: pongPositionCodec.encode(after),
            action: null,
            mover,
          })
        ).toEqual(cues);
      });

  test('a ball and paddles moving without a bounce make no cue', () => {
    const moved = rally({}, { x: centre.x + 8, y: centre.y + 3 });
    expect(
      pongCues({
        before: pongPositionCodec.encode(rally()),
        after: pongPositionCodec.encode({
          ...moved,
          paddles: { left: { ...paddle, y: 380 }, right: paddle },
        }),
        action: null,
        mover: 'viewer',
      })
    ).toEqual([]);
  });

  test('a court that did not change makes no cue', () => {
    const position = pongPositionCodec.encode(rally({ paddles: 1 }));
    expect(
      pongCues({
        before: position,
        after: position,
        action: null,
        mover: 'viewer',
      })
    ).toEqual([]);
  });

  test('a first position makes no cue', () => {
    expect(
      pongCues({
        before: null,
        after: pongPositionCodec.encode(rally()),
        action: null,
        mover: 'watcher',
      })
    ).toEqual([]);
  });

  test('a position that is not a pong court makes no cue', () => {
    expect(
      pongCues({
        before: 'c4:1:',
        after: 'c4:1:3',
        action: null,
        mover: 'viewer',
      })
    ).toEqual([]);
  });
});
