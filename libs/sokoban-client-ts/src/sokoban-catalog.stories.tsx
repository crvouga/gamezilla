import { sokobanPuzzleContent } from '@libs/sokoban-shared-ts/sokoban-puzzle-content';
import { sokobanSeedPacks } from '@libs/sokoban-shared-ts/sokoban-seed-packs';
import { fn } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { SokobanHistory } from './sokoban-history.example';
import { SokobanPlayer } from './sokoban-player';

const pack = sokobanSeedPacks[1];
const puzzle = pack?.puzzles[0];
const next = pack?.puzzles[1];
if (!pack || !puzzle || !next) throw new Error('Missing Sokoban catalog pack');
const start = sokobanPuzzleContent.rules.initial(puzzle.definition);
if (!start.accepted) throw new Error('The first catalog puzzle cannot open');

function solved(): string {
  if (!puzzle) throw new Error('Missing Sokoban catalog puzzle');
  let change = start;
  for (const action of puzzle.witness)
    if (change.accepted)
      change = sokobanPuzzleContent.rules.apply(
        puzzle.definition,
        change.state,
        action
      );
  if (!change.accepted) throw new Error('A shipped witness was refused');
  return change.state;
}

const openLibrary = fn();

const meta = {
  id: 'screens-games-sokoban-catalog',
  title: 'Screens/Space/Boards/Sokoban/Catalog',
  component: SokobanPlayer,
  tags: ['autodocs'],
  parameters: { appRouter: true },
  args: {
    definition: puzzle.definition,
    state: start.state,
    onAction: fn(),
    disabled: false,
  },
  render: (args) => (
    <SokobanHistory
      {...args}
      puzzle={{
        title: puzzle.title,
        description: puzzle.description,
        difficulty: puzzle.difficulty,
        pack: { title: pack.title, position: 1, total: pack.puzzles.length },
      }}
      nextTitle={next.title}
      onOpenLibrary={openLibrary}
    />
  ),
} satisfies Meta<typeof SokobanPlayer>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The first warehouse of the pack, fresh: the worker beside its crates. */
export const FirstWarehouse: Story = {};

/**
 * The same warehouse pushed home by its shipped solution: solved, with the
 * next puzzle in the pack offered.
 */
export const FirstWarehouseSolved: Story = { args: { state: solved() } };
