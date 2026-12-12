import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import {
  PUZZLE_PLAY_STORY_ARGS,
  PUZZLE_PLAY_STORY_CONTROLS_EXCLUDE,
  type PuzzlePlayStoryArgs,
  renderPuzzlePlayScene,
  StoryPuzzleBoard,
  withScreenFrame,
} from './puzzle-screen-story.example';
import { PuzzleStageScreenView } from './puzzle-stage-screen-view';

const meta = {
  id: 'screens-space-puzzles-grid-stage',
  title: 'Screens/Space/Puzzles/Grid Stage',
  component: PuzzleStageScreenView,
  tags: ['autodocs'],
  decorators: [withScreenFrame],
  render: (args, context) =>
    renderPuzzlePlayScene(args, context, StoryPuzzleBoard),
  parameters: {
    appRouter: true,
    controls: { exclude: [...PUZZLE_PLAY_STORY_CONTROLS_EXCLUDE] },
  },
  args: { ...PUZZLE_PLAY_STORY_ARGS, boardSizing: 'width' },
} satisfies Meta<PuzzlePlayStoryArgs>;
export default meta;
type Story = StoryObj<Omit<typeof meta, 'component'>>;

/** The shared puzzle controls frame a grid board during an active attempt. */
export const Solving: Story = {};
