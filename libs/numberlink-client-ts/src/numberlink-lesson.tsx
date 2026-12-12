import {
  type GameLesson,
  puzzleLessonStep,
} from '@libs/how-to-play-client-ts/lesson';
import { crossroads } from '@libs/numberlink-shared-ts/numberlink-crossroads';
import { numberlinkPuzzleContent } from '@libs/numberlink-shared-ts/numberlink-puzzle-content';
import {
  connectedPairs,
  decodeNumberlinkState,
} from '@libs/numberlink-shared-ts/numberlink-state';
import type { NumberlinkDefinition } from '@libs/numberlink-shared-ts/numberlink-types';
import { t } from '@lingui/core/macro';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';

const NumberlinkPlayer = deferredComponent(
  () => import('./numberlink-player'),
  'NumberlinkPlayer'
);

const board: NumberlinkDefinition = {
  format: 1,
  width: 3,
  height: 2,
  coverage: 'all',
  pairs: [
    {
      id: 'one',
      label: '1',
      color: 'red',
      endpoints: [
        { x: 0, y: 0 },
        { x: 2, y: 0 },
      ],
    },
    {
      id: 'two',
      label: '2',
      color: 'blue',
      endpoints: [
        { x: 0, y: 1 },
        { x: 2, y: 1 },
      ],
    },
  ],
};
const definition = JSON.stringify(board);
const topRow = JSON.stringify({
  pairId: 'one',
  cells: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 2, y: 0 },
  ],
});
const cornerBoard: NumberlinkDefinition = {
  format: 1,
  width: 3,
  height: 3,
  coverage: 'all',
  pairs: [
    {
      id: 'one',
      label: '1',
      color: 'red',
      endpoints: [
        { x: 0, y: 0 },
        { x: 2, y: 2 },
      ],
    },
    {
      id: 'two',
      label: '2',
      color: 'blue',
      endpoints: [
        { x: 0, y: 1 },
        { x: 1, y: 1 },
      ],
    },
  ],
};
const cornerDefinition = JSON.stringify(cornerBoard);

const edgeBoard: NumberlinkDefinition = {
  format: 1,
  width: 3,
  height: 3,
  coverage: 'all',
  pairs: [
    {
      id: 'one',
      label: '1',
      color: 'red',
      endpoints: [
        { x: 0, y: 2 },
        { x: 2, y: 2 },
      ],
    },
    {
      id: 'two',
      label: '2',
      color: 'blue',
      endpoints: [
        { x: 1, y: 1 },
        { x: 1, y: 2 },
      ],
    },
  ],
};
const edgeDefinition = JSON.stringify(edgeBoard);

const threePairBoard: NumberlinkDefinition = {
  format: 1,
  width: 4,
  height: 3,
  coverage: 'all',
  pairs: [
    {
      id: 'one',
      label: '1',
      color: 'red',
      endpoints: [
        { x: 0, y: 0 },
        { x: 3, y: 0 },
      ],
    },
    {
      id: 'two',
      label: '2',
      color: 'blue',
      endpoints: [
        { x: 0, y: 1 },
        { x: 0, y: 2 },
      ],
    },
    {
      id: 'three',
      label: '3',
      color: 'green',
      endpoints: [
        { x: 2, y: 1 },
        { x: 2, y: 2 },
      ],
    },
  ],
};
const threePairDefinition = JSON.stringify(threePairBoard);

const rules = numberlinkPuzzleContent.rules;
function tutorial(index: number): string {
  const puzzle = crossroads.puzzles[index];
  if (!puzzle) throw new Error('Missing Crossroads lesson');
  return puzzle.definition;
}

export const numberlinkLesson: GameLesson = [
  puzzleLessonStep(rules, NumberlinkPlayer, {
    definition,
    id: 'join-matching-numbers',
    objective: () => t`Draw an unbroken path between a pair.`,
    title: () => t`Join matching numbers`,
    explanation: () =>
      t`On a square grid, draw horizontally and vertically. Paths can only cross at a bridge. Tap a number to clear its pipe, or drag from it to redraw.`,
    prompt: () =>
      t`Join the 1s across the top row. Drag between them, or press Enter at a 1, use the arrows and press Enter again.`,
    success: () =>
      t`The 1s are connected. Other paths must go around this path.`,
    reachedGoal: (state) => {
      const progress = decodeNumberlinkState(board, state);
      return (
        progress.valid && connectedPairs(board, progress.value).includes('one')
      );
    },
  }),
  puzzleLessonStep(rules, NumberlinkPlayer, {
    definition,
    before: [topRow],
    id: 'fill-the-board',
    objective: () => t`Route the last path through the empty cells.`,
    title: () => t`Fill the board`,
    explanation: () =>
      t`In full-coverage Numberlink puzzles, every pair must be connected and every single square on the grid must belong to a path.`,
    prompt: () =>
      t`Connect the 2s through the remaining cells in the bottom row.`,
    success: () => t`Both pairs are joined and every cell is covered.`,
    reachedGoal: (state) => rules.complete(definition, state),
  }),
  puzzleLessonStep(rules, NumberlinkPlayer, {
    definition: cornerDefinition,
    id: 'turn-a-corner',
    objective: () => t`Bend paths around corners to fill every square.`,
    title: () => t`Turn a corner`,
    explanation: () =>
      t`A path does not have to take the shortest straight line—bending around corners lets you cover every empty square without blocking other pairs.`,
    prompt: () =>
      t`Route the 1s across the top and down the right edge, then loop the 2s through the bottom-left corner so every cell is covered.`,
    success: () =>
      t`Paths can bend around corners to leave clean space for the next pair.`,
    reachedGoal: (state) => rules.complete(cornerDefinition, state),
  }),
  puzzleLessonStep(rules, NumberlinkPlayer, {
    definition: edgeDefinition,
    id: 'hug-the-edges',
    objective: () => t`Wrap an outer pair around the border without crossing.`,
    title: () => t`Hug the edges`,
    explanation: () =>
      t`Routing outer pairs along the board’s perimeter keeps the middle open for interior pairs so paths never cut each other off.`,
    challenge: () =>
      t`The 2s sit right between the 1s. Connect both pairs and cover all nine squares.`,
    prompt: () =>
      t`Wrap the 1s all the way around the left, top, and right edges, then join the 2s straight down the middle.`,
    success: () =>
      t`Hugging the board perimeter keeps outer pairs from cutting off interior endpoints.`,
    reachedGoal: (state) => rules.complete(edgeDefinition, state),
  }),
  puzzleLessonStep(rules, NumberlinkPlayer, {
    definition: threePairDefinition,
    id: 'connect-three-pairs',
    objective: () => t`Route three pairs cleanly with full board coverage.`,
    title: () => t`Connect three pairs`,
    explanation: () =>
      t`Corner cells only have two neighbours, so any path entering an empty corner must immediately turn out of it. Checking corners first narrows down the layout.`,
    challenge: () =>
      t`Connect all three pairs and leave no empty squares behind.`,
    prompt: () =>
      t`Join the 1s straight across the top row, then loop the 2s and 3s around their adjacent empty cells in the lower two rows.`,
    success: () =>
      t`All three pairs connected with zero empty cells! Watching dead-end corners makes bigger boards easy to read.`,
    reachedGoal: (state) => rules.complete(threePairDefinition, state),
  }),

  puzzleLessonStep(rules, NumberlinkPlayer, {
    definition: tutorial(1),
    id: 'wall-detour',
    title: () => t`Go around walls`,
    objective: () => t`Find a detour for the 1s.`,
    explanation: () =>
      t`Bright bars block movement in both directions. On irregular boards, cutouts are outside the puzzle.`,
    prompt: () =>
      t`From the top left move down, right, up, right, down, right, up. Join the 2s across the bottom.`,
    success: () => t`Both paths avoided every wall.`,
    reachedGoal: (state) => rules.complete(tutorial(1), state),
  }),
  puzzleLessonStep(rules, NumberlinkPlayer, {
    definition: tutorial(3),
    id: 'two-lanes',
    title: () => t`Cross a bridge`,
    objective: () => t`Fill both lanes without turning.`,
    explanation: () =>
      t`Two different paths can share this cell. They must both go straight through it.`,
    prompt: () => t`Connect the 1s vertically and the 2s horizontally.`,
    success: () => t`Each pair kept its own lane.`,
    reachedGoal: (state) => rules.complete(tutorial(3), state),
  }),
  puzzleLessonStep(rules, NumberlinkPlayer, {
    definition: tutorial(4),
    id: 'portal-jump',
    title: () => t`Use a portal`,
    objective: () => t`Carry a path between matching letters.`,
    explanation: () =>
      t`Entering a letter jumps to its twin. Lift and resume at the exit. Keyboard focus jumps automatically.`,
    prompt: () =>
      t`Start at the top right 2 and go left into A. Continue left from the other A. Run the 1s through the middle row.`,
    success: () => t`You used both halves of the portal.`,
    reachedGoal: (state) => rules.complete(tutorial(4), state),
  }),
  puzzleLessonStep(rules, NumberlinkPlayer, {
    definition: tutorial(5),
    id: 'six-neighbors',
    title: () => t`Six directions`,
    objective: () => t`Fill all three lanes of a hex bridge.`,
    explanation: () =>
      t`Hexagons connect across shared edges. Use left and right arrows, Q and E for upper diagonals, Z and C for lower diagonals.`,
    prompt: () =>
      t`Draw each pair through the center and out the opposite side.`,
    success: () =>
      t`All three lanes are full. Try Grand junction in the Crossroads pack.`,
    reachedGoal: (state) => rules.complete(tutorial(5), state),
  }),
];
