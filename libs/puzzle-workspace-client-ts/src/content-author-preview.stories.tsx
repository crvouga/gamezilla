import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { ContentAuthorScreenView } from './content-author-screen-view';
import {
  AUTHOR_STORY_ARGS,
  AUTHOR_STORY_PARAMETERS,
  renderAuthorStory,
} from './content-author-story.example';

const meta = {
  id: 'screens-puzzle-packs-builder-preview',
  title: 'Screens/Space/Puzzle packs/Builder preview',
  component: ContentAuthorScreenView,
  render: (args) => renderAuthorStory(args),
  parameters: AUTHOR_STORY_PARAMETERS,
  args: {
    ...AUTHOR_STORY_ARGS,
    place: { screen: 'preview', puzzleId: null },
  },
} satisfies Meta<typeof ContentAuthorScreenView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A puzzle draft as a solver sees it: its board, nothing to change. */
export const Puzzle: Story = {};
