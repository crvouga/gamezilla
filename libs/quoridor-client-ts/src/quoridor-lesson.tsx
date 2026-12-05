import {
  type GameLesson,
  practiceBoard,
  turnLessonStep,
} from '@libs/how-to-play-client-ts/lesson';
import {
  quoridorHillRules,
  quoridorRules,
} from '@libs/quoridor-shared-ts/quoridor-rules';
import { t } from '@lingui/core/macro';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';

const QuoridorBoard = deferredComponent(
  () => import('./quoridor-board'),
  'QuoridorBoard'
);

type LessonRules = typeof quoridorRules;
type LessonBoard = ReturnType<typeof practiceBoard>;

const HILL_BLOCK_BEFORE = ['e2', 'a4', 'e8', 'i4'];
const CLASSIC_BLOCK_BEFORE = ['e2', 'e8'];

const HILL_REACH_BEFORE = [
  'e2',
  'a4',
  'e8',
  'i4',
  'e3',
  'a3',
  'e7',
  'i3',
  'e4',
  'a2',
  'e6',
  'i2',
];

const CLASSIC_REACH_BEFORE = [
  'e2',
  'd9',
  'e3',
  'd8',
  'e4',
  'd7',
  'e5',
  'd6',
  'e6',
  'd5',
  'e7',
  'd4',
  'e8',
  'd3',
];

function advanceStep(rules: LessonRules, board: LessonBoard) {
  return turnLessonStep(rules, board, {
    before: [],
    action: 'e2',
    id: 'advance-your-pawn',
    objective: () => t`Use your turn to move one square.`,
    title: () => t`Advance your pawn`,
    prompt: () =>
      t`Move South's circle one square forward, from e1 to e2. Tap e2 or choose it with the keyboard.`,
    success: () => t`Your pawn is on e2. Moving one square uses your turn.`,
  });
}

function blockStep(rules: LessonRules, board: LessonBoard, hill: boolean) {
  return turnLessonStep(rules, board, {
    before: hill ? HILL_BLOCK_BEFORE : CLASSIC_BLOCK_BEFORE,
    action: 'd6h',
    id: 'block-a-crossing',
    objective: () => t`Preview and place a wall across two paths.`,
    title: () => t`Block a crossing`,
    prompt: () =>
      t`Tap the gap above the right half of d6 to preview a wall. Tap the same gap again to place it. With a keyboard, open Coordinates and choose Horizontal wall, d6, then Place wall.`,
    success: () =>
      t`The wall blocks two crossings. Each pawn still has a route to its goal.`,
  });
}

function reachStep(rules: LessonRules, board: LessonBoard, hill: boolean) {
  return turnLessonStep(rules, board, {
    before: hill ? HILL_REACH_BEFORE : CLASSIC_REACH_BEFORE,
    action: hill ? 'e5' : 'e9',
    id: 'reach-your-goal',
    objective: () => t`Win by reaching your destination.`,
    title: () => t`Reach your goal`,
    prompt: () =>
      hill
        ? t`South is one move from the hill. Move to the star on e5.`
        : t`South is one move from the opposite row. Move to e9.`,
    success: () =>
      hill
        ? t`You reached the central hill and won the practice game.`
        : t`You reached North's home row and won the practice game.`,
  });
}

export function quoridorLesson(hill: boolean): GameLesson {
  const rules = hill ? quoridorHillRules : quoridorRules;
  const board = practiceBoard(QuoridorBoard);
  return [
    advanceStep(rules, board),
    blockStep(rules, board, hill),
    reachStep(rules, board, hill),
  ];
}
