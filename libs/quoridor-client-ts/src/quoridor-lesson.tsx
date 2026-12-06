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

const CLASSIC_JUMP_BEFORE = ['e2', 'e8', 'e3', 'e7', 'e4', 'e6', 'e5', 'd1v'];
const HILL_JUMP_BEFORE = [
  'd1',
  'b5',
  'd9',
  'h5',
  'd2',
  'c5',
  'c9',
  'g5',
  'c2',
  'd5',
  'b9',
  'f5',
  'd2',
  'd4',
  'a9',
  'g5',
  'e2',
  'd3',
  'b9',
  'h5',
  'd2',
  'a1v',
  'c9',
  'g5',
];

const CLASSIC_DIAG_BEFORE = ['e2', 'e8', 'e3', 'e7', 'e4', 'e6', 'e5', 'd6h'];
const HILL_DIAG_BEFORE = [
  'd1',
  'b5',
  'd9',
  'h5',
  'd2',
  'c5',
  'c9',
  'g5',
  'c2',
  'd5',
  'b9',
  'f5',
  'd2',
  'd4',
  'a9',
  'g5',
  'e2',
  'd3',
  'b9',
  'h5',
  'd2',
  'd3h',
  'c9',
  'g5',
];

const CLASSIC_DETOUR_BEFORE = ['e2', 'e8', 'e3', 'e7'];
const HILL_DETOUR_BEFORE = ['e2', 'b5', 'e8', 'h5'];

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

function jumpStep(rules: LessonRules, board: LessonBoard, hill: boolean) {
  return turnLessonStep(rules, board, {
    before: hill ? HILL_JUMP_BEFORE : CLASSIC_JUMP_BEFORE,
    action: hill ? 'd4' : 'e7',
    id: 'jump-an-opponent',
    objective: () => t`Leap straight over an adjacent opposing pawn.`,
    title: () => t`Jump an opponent`,
    prompt: () =>
      hill
        ? t`An opponent stands directly in front of you on d3. Jump straight over them onto d4.`
        : t`North stands directly in front of you on e6. Jump straight over them onto e7.`,
    success: () =>
      t`When two pawns meet face-to-face with an open space behind, you can jump straight over in one move.`,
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

function diagonalStep(rules: LessonRules, board: LessonBoard, hill: boolean) {
  return turnLessonStep(rules, board, {
    before: hill ? HILL_DIAG_BEFORE : CLASSIC_DIAG_BEFORE,
    action: hill ? 'e3' : 'f6',
    accepts: (action) =>
      hill
        ? action === 'e3' || action === 'c3'
        : action === 'f6' || action === 'd6',
    id: 'diagonal-sidestep',
    objective: () =>
      t`Jump diagonally when a wall blocks the square behind a pawn.`,
    title: () => t`Diagonal sidestep`,
    challenge: () =>
      t`A wall blocks the straight jump behind the opposing pawn. Find a diagonal jump around them.`,
    prompt: () =>
      hill
        ? t`Step diagonally around the blocked pawn onto e3 or c3.`
        : t`Step diagonally around North onto f6 or d6.`,
    success: () =>
      t`Whenever a wall or board edge blocks a straight jump, you may sidestep diagonally to either open side.`,
  });
}

function detourStep(rules: LessonRules, board: LessonBoard, hill: boolean) {
  return turnLessonStep(rules, board, {
    before: hill ? HILL_DETOUR_BEFORE : CLASSIC_DETOUR_BEFORE,
    action: 'e7v',
    id: 'place-a-vertical-wall',
    objective: () => t`Use a vertical wall to seal a side corridor.`,
    title: () => t`Place a vertical wall`,
    challenge: () =>
      t`Seal the right side of North’s lane with a vertical wall at e7.`,
    prompt: () =>
      t`Place a vertical wall at e7—tap the vertical gap beside e7 twice, or open Coordinates and choose Vertical wall, e7, then Place wall.`,
    success: () =>
      t`Vertical and horizontal walls work together to funnel opponents into longer detours.`,
  });
}

export function quoridorLesson(hill: boolean): GameLesson {
  const rules = hill ? quoridorHillRules : quoridorRules;
  const board = practiceBoard(QuoridorBoard);
  return [
    advanceStep(rules, board),
    blockStep(rules, board, hill),
    reachStep(rules, board, hill),
    jumpStep(rules, board, hill),
    diagonalStep(rules, board, hill),
    detourStep(rules, board, hill),
  ];
}
