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
  {
    id: 'puzzle-count-to-five',
    title: 'Count to five',
    published: true,
    available: true,
  },
  {
    id: 'puzzle-count-to-seven',
    title: 'Count to seven',
    published: true,
    available: true,
  },
  {
    id: 'puzzle-count-to-nine',
    title: 'Count to nine',
    published: false,
    available: true,
  },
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
      {
        slots: () => ({
          preview: (
            <ContentPackPreviewView
              {...args}
              previewed={
                args.previewed === null
                  ? null
                  : {
                      ...args.previewed,
                      board: <StoryCountingPlayer state="count:0" disabled />,
                    }
              }
            />
          ),
        }),
      }
    ),
};

/** One of a pack's puzzles, named with its place in the pack, previewed. */
export const PackPuzzle: Story = {
  args: {
    previewed: {
      title: 'Count to seven',
      position: 2,
      board: null,
    },
  },
  render: (args) =>
    renderAuthorStory(
      {
        ...AUTHOR_STORY_ARGS,
        ...AUTHOR_STORY_PACK,
        place: { screen: 'preview', puzzleId: 'puzzle-count-to-seven' },
      },
      {
        slots: () => ({
          preview: (
            <ContentPackPreviewView
              {...args}
              previewed={
                args.previewed === null
                  ? null
                  : {
                      ...args.previewed,
                      board: <StoryCountingPlayer state="count:0" disabled />,
                    }
              }
            />
          ),
        }),
      }
    ),
};

/** A pack with no puzzles yet: nothing to preview, and where to add them. */
export const EmptyPack: Story = {
  ...Pack,
  args: { items: [] },
};

/** A draft puzzle with no title yet, opened from the pack: named as untitled. */
export const UntitledPuzzle: Story = {
  args: {
    items: [
      ...PACK_ITEMS,
      {
        id: 'puzzle-untitled',
        title: '',
        published: false,
        available: true,
      },
    ],
    previewed: {
      title: '',
      position: 4,
      board: null,
    },
  },
  render: (args) =>
    renderAuthorStory(
      {
        ...AUTHOR_STORY_ARGS,
        ...AUTHOR_STORY_PACK,
        place: { screen: 'preview', puzzleId: 'puzzle-untitled' },
      },
      {
        slots: () => ({
          preview: (
            <ContentPackPreviewView
              {...args}
              previewed={
                args.previewed === null
                  ? null
                  : {
                      ...args.previewed,
                      board: <StoryCountingPlayer state="count:0" disabled />,
                    }
              }
            />
          ),
        }),
      }
    ),
};

/** A puzzle that has not reached this device is listed as unavailable. */
export const UnavailablePuzzle: Story = {
  ...Pack,
  args: {
    items: [
      ...PACK_ITEMS,
      {
        id: 'puzzle-unavailable',
        title: '',
        published: false,
        available: false,
      },
    ],
  },
};
