import { ContentAuthorScreenView } from '@libs/puzzle-workspace-client-ts/content-author-screen-view';
import { expect, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import {
  AUTHOR_STORY_ARGS,
  AUTHOR_STORY_PACK,
  AUTHOR_STORY_PARAMETERS,
  renderAuthorStory,
} from './content-author-story.example';
import {
  StoryCountingEditor,
  StoryDraftHistory,
  StoryPackEditor,
} from './content-story.example';

const meta = {
  id: 'screens-puzzle-packs-builder-board',
  title: 'Screens/Space/Puzzle packs/Builder board',
  component: ContentAuthorScreenView,
  render: (args) => renderAuthorStory(args),
  parameters: AUTHOR_STORY_PARAMETERS,
  args: { ...AUTHOR_STORY_ARGS, place: { screen: 'board' } },
} satisfies Meta<typeof ContentAuthorScreenView>;
export default meta;
type Story = StoryObj<typeof meta>;

/**
 * A puzzle draft: the board is the screen. Back to Build, the draft's
 * title and its details over one status line, the game's own editor, then
 * undo and redo in the bar under it.
 */
export const Puzzle: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const undo = canvas.getByRole('button', { name: 'Undo' });
    const redo = canvas.getByRole('button', { name: 'Redo' });
    await expect(undo).toBeVisible();
    await expect(undo).toBeEnabled();
    await expect(redo).toBeVisible();
    await expect(redo).toBeDisabled();
    await expect(
      canvas.getByTestId('content-author-open-details')
    ).toBeVisible();
    await expect(canvas.getByTestId('content-author-leave')).toBeVisible();
  },
};

/** The game cannot play the board yet: the line over it says so. */
export const Unplayable: Story = { args: { playable: false } };

/** A save failed: said under the header with its retry; the edits stay. */
export const SaveFailed: Story = {
  args: {
    save: {
      saving: false,
      dirty: true,
      error: 'There is no room left on this device.',
    },
  },
};

/**
 * A pack: its puzzles numbered in order, each with its tools, published
 * puzzles to add and a new one to create, instead of a game editor.
 */
export const Pack: Story = {
  args: AUTHOR_STORY_PACK,
  render: (args) =>
    renderAuthorStory(args, { slots: () => ({ stage: <StoryPackEditor /> }) }),
};

/** The draft is saving: the editor and its history wait for it. */
export const Saving: Story = {
  args: { save: { saving: true, dirty: true, error: null }, disabled: true },
  render: (args) =>
    renderAuthorStory(args, {
      slots: () => ({
        history: <StoryDraftHistory disabled />,
        stage: <StoryCountingEditor target="7" disabled />,
      }),
    }),
};

/** Another device kept a different copy: said over the board too. */
export const Conflicted: Story = { args: { conflicted: true } };
