import {
  AUTHOR_STORY_ARGS,
  AUTHOR_STORY_PACK,
  AUTHOR_STORY_PARAMETERS,
  renderAuthorStory,
} from '@libs/puzzle-workspace-client-ts/content-author-story.example';
import { fn } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { ContentPackEditorView } from './content-pack-editor-view';
import {
  PACK_STORY_CANDIDATES,
  PACK_STORY_COUNT,
  renderCountingPreview,
  StoryPackCreate,
  StoryPackOrder,
} from './content-pack-story.example';

const meta = {
  id: 'screens-puzzle-packs-builder-pack-editor',
  title: 'Screens/Space/Puzzle packs/Builder pack editor',
  component: ContentPackEditorView,
  parameters: AUTHOR_STORY_PARAMETERS,
  args: {
    readable: true,
    count: PACK_STORY_COUNT,
    order: null,
    candidates: PACK_STORY_CANDIDATES,
    addDisabled: false,
    onAdd: fn(),
  },
} satisfies Meta<typeof ContentPackEditorView>;
export default meta;
type Story = StoryObj<typeof meta>;

/**
 * A pack as the builder's board: its puzzles numbered in order, each with its
 * tools, published puzzles to add and a new one to create, instead of a game
 * editor.
 */
export const InBuilder: Story = {
  render: (args) =>
    renderAuthorStory(
      { ...AUTHOR_STORY_ARGS, ...AUTHOR_STORY_PACK },
      {
        slots: () => ({
          stage: (
            <ContentPackEditorView
              {...args}
              order={<StoryPackOrder />}
              renderPreview={renderCountingPreview}
              create={<StoryPackCreate />}
            />
          ),
        }),
      }
    ),
};
