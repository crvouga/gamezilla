import {
  type GameLesson,
  puzzleLessonStep,
} from '@libs/how-to-play-client-ts/lesson';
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
export const numberlinkLesson: GameLesson = [
  puzzleLessonStep(rules, NumberlinkPlayer, {
    definition,
    id: 'join-matching-numbers',
    objective: () => t`Draw an unbroken path between a pair.`,
    title: () => t`Join matching numbers`,
    explanation: () =>
      t`Connect each matching pair of numbers with an unbroken orthogonal path. Paths cannot branch or cross over one another.`,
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
];
