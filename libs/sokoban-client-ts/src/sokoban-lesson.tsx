import {
  type GameLesson,
  puzzleLessonStep,
} from '@libs/how-to-play-client-ts/lesson';
import { sokobanPuzzleContent } from '@libs/sokoban-shared-ts/sokoban-puzzle-content';
import { sokobanStarterPack } from '@libs/sokoban-shared-ts/sokoban-starter-pack';
import { t } from '@lingui/core/macro';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';

const SokobanPlayerView = deferredComponent(
  () => import('./sokoban-player'),
  'SokobanPlayerView'
);

const rules = sokobanPuzzleContent.rules;

function starter(id: string) {
  const entry = sokobanStarterPack.puzzles.find((puzzle) => puzzle.id === id);
  if (!entry) throw new Error(`Missing ${id} from Warehouse basics`);
  return entry;
}

const firstPush = starter('sokoban-starter-1');
const aroundCorner = starter('sokoban-starter-2');
const twoCrates = starter('sokoban-starter-3');
const planAhead = starter('sokoban-starter-4');

const step = (p: Parameters<typeof puzzleLessonStep>[2]) =>
  puzzleLessonStep(
    rules,
    (props) => (
      <SokobanPlayerView tour {...props} onReturnToLibrary={props.onLeave} />
    ),
    p
  );

export const sokobanLesson: GameLesson = [
  step({
    definition: firstPush.definition,
    accepts: (action) => action === 'r',
    id: 'line-up-the-push',
    objective: () => t`Position the worker behind a crate.`,
    title: () => t`Line up the push`,
    explanation: () =>
      t`In Sokoban you move a warehouse worker one square at a time and can only push crates forward—never pull them—so you must step behind a crate first.`,
    prompt: () =>
      t`Tap the square to the worker’s right, or press Right. Get behind the crate to push it.`,
    success: () =>
      t`You are beside the crate with an empty goal on its far side.`,
  }),
  step({
    definition: firstPush.definition,
    before: ['r'],
    accepts: (action) => action === 'r',
    id: 'push-onto-the-goal',
    objective: () => t`Push a crate onto its marked goal.`,
    title: () => t`Push onto the goal`,
    explanation: () =>
      t`Walking into a crate pushes it one square ahead when the space beyond it is clear. A puzzle is solved once every crate rests on a marked goal.`,
    prompt: () => t`Move right into the crate to push it onto the goal.`,
    success: () => t`Every crate is on a goal. You solved First push.`,
  }),
  step({
    definition: aroundCorner.definition,
    id: 'push-around-a-corner',
    objective: () =>
      t`Walk around a crate to change the direction you push it.`,
    title: () => t`Push around a corner`,
    explanation: () =>
      t`Because crates cannot be pulled, turning a crate around a corner requires leaving open space beside it so the worker can walk around to the new pushing side.`,
    prompt: () =>
      t`You can only push crates, never pull them. Push the crate one square down, then walk around its left side and push it right onto the goal.`,
    reachedGoal: (state) => rules.complete(aroundCorner.definition, state),
    success: () =>
      t`Nice steering! Changing direction means leaving room to step behind the crate on its new side.`,
  }),
  step({
    definition: twoCrates.definition,
    id: 'push-two-crates',
    objective: () =>
      t`Deliver two crates onto goals without trapping either one.`,
    title: () => t`Push two crates`,
    explanation: () =>
      t`A crate pushed into a wall corner without a goal can never be rescued. Check that each push keeps enough room to reach the crate’s other sides.`,
    challenge: () =>
      t`Push both crates onto the two corner goals without pushing either crate against a dead wall.`,
    prompt: () =>
      t`Push the right crate up one square, step left around the lower crate to push it up and left onto the left goal, then finish pushing the right crate onto the right goal.`,
    reachedGoal: (state) => rules.complete(twoCrates.definition, state),
    success: () =>
      t`Both crates are home! Keeping space behind each crate prevents dead ends.`,
  }),
  step({
    definition: planAhead.definition,
    id: 'plan-the-order',
    objective: () => t`Decide which crate to move first in a tight corridor.`,
    title: () => t`Plan the order`,
    explanation: () =>
      t`You can only push one crate at a time. In tight rooms, clearing the blocking crate first—or working backward from the goals—reveals a safe sequence.`,
    challenge: () =>
      t`A crate pushed in the wrong order blocks the corridor. Place both crates onto the two goals.`,
    prompt: () =>
      t`Start by pushing the lower crate left out of the way, then loop clockwise around the top to guide each crate into its goal.`,
    reachedGoal: (state) => rules.complete(planAhead.definition, state),
    success: () =>
      t`Solved! In tight rooms, planning the final push backward from the goals reveals the right order.`,
  }),
];
