import {
  AUTHOR_STORY_ARGS,
  AUTHOR_STORY_PACK,
  AUTHOR_STORY_PARAMETERS,
  renderAuthorStory,
} from '@libs/puzzle-workspace-client-ts/content-author-story.example';
import { StoryCountingPlayer } from '@libs/puzzle-workspace-client-ts/content-story.example';
import { fn } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import {
  type ContentPackPreviewItem,
  ContentPackPreviewView,
} from './content-pack-preview';

const PACK_ITEMS: readonly ContentPackPreviewItem[] = [
  { id: 'puzzle-count-to-five', title: 'Count to five', published: true },
  { id: 'puzzle-count-to-seven', title: 'Count to seven', published: true },
  { id: 'puzzle-count-to-nine', title: 'Count to nine', published: false },
];

const meta = {
  id: 'screens-puzzle-packs-builder-pack-preview',
  title: 'Screens/Space/Puzzle packs/Builder pack preview',
  component: ContentPackPreviewView,
  parameters: AUTHOR_STORY_PARAMETERS,
  args: {
    items: PACK_ITEMS,
    previewed: null,
    onSelect: fn(),
    onBack: fn(),
  },
} satisfies Meta<typeof ContentPackPreviewView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A pack draft: its puzzles, each opening its own preview. */
export const Pack: Story = {
  render: (args) =>
    renderAuthorStory(
      {
        ...AUTHOR_STORY_ARGS,
        ...AUTHOR_STORY_PACK,
        place: { screen: 'preview', puzzleId: null },
      },
      { slots: () => ({ preview: <ContentPackPreviewView {...args} /> }) }
    ),
};

/** One of a pack's puzzles, named with its place in the pack, previewed. */
export const PackPuzzle: Story = {
  args: {
    previewed: {
      title: 'Count to seven',
      position: 2,
      board: <StoryCountingPlayer state="count:0" disabled />,
    },
  },
  render: (args) =>
    renderAuthorStory(
      {
        ...AUTHOR_STORY_ARGS,
        ...AUTHOR_STORY_PACK,
        place: { screen: 'preview', puzzleId: 'puzzle-count-to-seven' },
      },
      { slots: () => ({ preview: <ContentPackPreviewView {...args} /> }) }
    ),
};
