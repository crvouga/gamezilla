import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { PuzzleRatingCard } from './puzzle-rating-card';
import { STORY_NO_STATS, STORY_STATS } from './puzzle-stats-story.example';

const meta = {
  id: 'product-puzzle-rating-card',
  title: 'Organisms/Puzzles/PuzzleRatingCard',
  component: PuzzleRatingCard,
  tags: ['autodocs'],
  args: { stats: STORY_STATS },
  render: (args) => (
    <StackVertical padding="lg" maxWidth="form">
      <PuzzleRatingCard {...args} />
    </StackVertical>
  ),
} satisfies Meta<typeof PuzzleRatingCard>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Up over the drawn games: the gain in green beside the rating. */
export const Rising: Story = {};

/** Down over the drawn games. */
export const Falling: Story = {
  args: {
    stats: {
      ...STORY_STATS,
      currentRating: 1462,
      ratingSeries: [1521, 1510, 1518, 1490, 1474, 1462],
    },
  },
};

/** Nothing rated yet: the starting rating alone. */
export const Unrated: Story = { args: { stats: STORY_NO_STATS } };
