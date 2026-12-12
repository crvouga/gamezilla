import type { LessonStep } from '@libs/how-to-play-client-ts/lesson';
import {
  decodeQuoridor,
  encodeQuoridor,
  type QuoridorMode,
} from '@libs/quoridor-shared-ts/quoridor';
import {
  type RouteTrial,
  raceLimit,
  trialAction,
  trialRounds,
  trialStart,
} from '@libs/quoridor-shared-ts/quoridor-training';
import { plural, t } from '@lingui/core/macro';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';

const Board = deferredComponent(
  () => import('./quoridor-board'),
  'QuoridorBoard'
);

function detourCopy(hill: boolean) {
  return {
    title: () => t`Design a detour`,
    objective: () => t`Delay North without changing another route length.`,
    challenge: () =>
      hill
        ? t`Add four steps to North’s route with one wall. Keep the other three distances unchanged.`
        : t`Add two steps to North’s route with one wall. Keep your distance unchanged.`,
    prompt: () =>
      hill
        ? t`Use the upright wall beside d6 as one side of a corner. Block North’s straight path.`
        : t`The wall beside d6 already closes one exit. Extend the detour to the right.`,
    explanation: () =>
      t`Compare routes and select a pawn to see every shortest path. Counts ignore pawns and jumps. Slide between gaps to compare walls. Release over a square to cancel or in a gap to place.`,
    mistakePrompt: () =>
      t`Check each distance before you commit. Only North should take a longer route.`,
    success: () =>
      t`You made North walk around the corner without slowing anyone else.`,
  };
}

function raceCopy(mode: QuoridorMode, trial: RouteTrial) {
  const defense = trial === 'defense';
  const limit = raceLimit(mode, trial);
  return {
    title: () => (defense ? t`One move from defeat` : t`Beat the runners`),
    objective: () => t`Win as South in at most ${limit} turns.`,
    challenge: () =>
      defense
        ? t`A rival can win next turn. Stop them and win as South in three turns.`
        : t`Race as South. Reach the goal in ${limit} turns or fewer, before any runner.`,
    prompt: () =>
      defense
        ? mode === 'hill'
          ? t`Close the west entrance to e5. Leave the approach from e4 open.`
          : t`Turn the short wall near e2 into a corner. Then sprint up the d file.`
        : mode === 'hill'
          ? t`Get to d4 as West approaches. The wall behind e4 lets you jump diagonally onto the hill.`
          : t`Stop one square short of a face-off. Spend a turn on a wall and let North approach so you can jump.`,
    explanation: () =>
      t`Runners move after you, choosing the landing closest to their goal. They can jump. Route lengths count walking steps around walls, ignoring pawns. Undo takes back a full round.`,
    mistakePrompt: () =>
      t`That line runs out of time or lets a runner win. Try a different move or undo a round.`,
    success: () =>
      defense
        ? t`One wall bought you the time to finish first.`
        : t`You won the race within the turn limit.`,
  };
}

export function routeTrial(mode: QuoridorMode, trial: RouteTrial): LessonStep {
  const start = trialStart(mode, trial);
  const detour = trial === 'detour';
  return {
    id: 'route-' + trial,
    ...(detour ? detourCopy(mode === 'hill') : raceCopy(mode, trial)),
    initial: () => encodeQuoridor(start),
    play: (position, action) => trialAction(start, trial, position, action),
    reachedGoal: (position) => detour || decodeQuoridor(position).winner === 0,
    nextPrompt: (position) => {
      const game = decodeQuoridor(position);
      const left = raceLimit(mode, trial) - trialRounds(game, start);
      const replies = game.actions.slice(1 - game.pawns.length).join(' · ');
      if (!trialRounds(game, start))
        return t`Back at the start. Play as South.`;
      const turns = plural(left, {
        one: 'South has one turn left.',
        other: 'South has # turns left.',
      });
      return t`Runners played ${replies}. ${turns}`;
    },
    Board: (props) => (
      <Board
        position={props.position}
        orientation="white"
        interactive={!props.complete && !props.readOnly}
        syncKey={props.syncKey}
        onAction={props.onAction}
        testId="practice-board"
        setup={null}
        hand={null}
        committed={[]}
        commitment={null}
        sound
        training={{ start, trial }}
      />
    ),
  };
}
