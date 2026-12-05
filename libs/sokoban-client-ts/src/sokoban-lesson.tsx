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

const puzzle = sokobanStarterPack.puzzles.find(
  (entry) => entry.id === 'sokoban-starter-1'
);
if (!puzzle) throw new Error('Missing First push from Warehouse basics');
const step = (p: Parameters<typeof puzzleLessonStep>[2]) =>
  puzzleLessonStep(
    sokobanPuzzleContent.rules,
    (props) => (
      <SokobanPlayerView tour {...props} onReturnToLibrary={props.onLeave} />
    ),
    p
  );
export const sokobanLesson: GameLesson = [
  step({
    definition: puzzle.definition,
    accepts: (action) => action === 'r',
    id: 'line-up-the-push',
    objective: () => t`Position the worker behind a crate.`,
    title: () => t`Line up the push`,
    prompt: () =>
      t`Tap the square to the worker’s right, or press Right. Get behind the crate to push it.`,
    success: () =>
      t`You are beside the crate with an empty goal on its far side.`,
  }),
  step({
    definition: puzzle.definition,
    before: ['r'],
    accepts: (action) => action === 'r',
    id: 'push-onto-the-goal',
    objective: () => t`Push a crate onto its marked goal.`,
    title: () => t`Push onto the goal`,
    prompt: () => t`Move right into the crate to push it onto the goal.`,
    success: () => t`Every crate is on a goal. You solved First push.`,
  }),
];
