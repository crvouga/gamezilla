import {
  AUTHOR_STORY_ARGS,
  AUTHOR_STORY_PACK,
  AUTHOR_STORY_PARAMETERS,
  type AuthorStoryOptions,
  renderAuthorStory,
} from '@libs/puzzle-workspace-client-ts/content-author-story.example';
import { ContentLoadMore } from '@libs/puzzle-workspace-client-ts/content-load-more';
import type { JSX } from '@solidjs/web';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import {
  ContentPackEditorView,
  type ContentPackEditorViewProps,
} from './content-pack-editor-view';
import { ContentPackRemoval } from './content-pack-items';
import {
  PACK_PUZZLES,
  PACK_STORY_CANDIDATES,
  PACK_STORY_COUNT,
  packStoryWaitingOn,
  renderCountingPreview,
  StoryPackCreate,
  StoryPackOrder,
  type StoryPackPuzzle,
} from './content-pack-story.example';

type EditorSlots = {
  readonly puzzles?: readonly StoryPackPuzzle[];
  readonly create?: JSX.Element;
  readonly loadMore?: JSX.Element;
};

function renderInBuilder(
  args: ContentPackEditorViewProps,
  slots: EditorSlots = {},
  options: Pick<AuthorStoryOptions, 'confirms'> = {}
): JSX.Element {
  const puzzles = slots.puzzles ?? PACK_PUZZLES;
  return renderAuthorStory(
    {
      ...AUTHOR_STORY_ARGS,
      ...AUTHOR_STORY_PACK,
      disabled: args.addDisabled,
    },
    {
      ...options,
      publication: {
        waitingOn: args.readable ? packStoryWaitingOn(puzzles) : [],
      },
      slots: () => ({
        stage: (
          <ContentPackEditorView
            {...args}
            order={
              <StoryPackOrder puzzles={puzzles} disabled={args.addDisabled} />
            }
            renderPreview={renderCountingPreview}
            create={
              slots.create ?? <StoryPackCreate disabled={args.addDisabled} />
            }
            loadMore={slots.loadMore}
          />
        ),
      }),
    }
  );
}

const meta = {
  id: 'screens-puzzle-packs-builder-pack-editor',
  title: 'Screens/Space/Puzzle packs/Builder pack editor',
  component: ContentPackEditorView,
  tags: ['autodocs'],
  render: (args) => renderInBuilder(args),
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
export const InBuilder: Story = {};

/** A new pack with nothing in it yet: what to do, and the ways to add. */
export const Empty: Story = {
  args: { count: 0 },
  render: (args) => renderInBuilder(args, { puzzles: [] }),
};

/** No published puzzle is left to add: said under the search. */
export const NothingToAdd: Story = { args: { candidates: [] } };

const MANY_CANDIDATES = [
  ...PACK_STORY_CANDIDATES,
  {
    id: 'revision-eleven',
    title: 'Eleven in three moves',
    caption: 'Easy',
    preview: 'target:11',
  },
  {
    id: 'revision-twenty',
    title: 'Twenty without a single step of one, all the way from nothing',
    caption: 'Hard',
    preview: 'target:20',
  },
  {
    id: 'revision-fifteen',
    title: 'Fifteen exactly',
    caption: 'Medium',
    preview: 'target:15',
  },
];

/** More published puzzles wait on a further page: the list's end loads them. */
export const MorePublished: Story = {
  args: { candidates: MANY_CANDIDATES },
  render: (args) =>
    renderInBuilder(args, {
      loadMore: (
        <ContentLoadMore
          page={{ hasMore: () => true, more: fn() }}
          loadedCount={MANY_CANDIDATES.length}
          label="Load more published puzzles"
        />
      ),
    }),
};

/** A search that matches no published puzzle says so. */
export const NoMatch: Story = {
  args: { candidates: MANY_CANDIDATES },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(
      await canvas.findByLabelText('Find a published puzzle'),
      'hexagon'
    );
    await expect(await canvas.findByText('No matching puzzles.')).toBeVisible();
  },
};

/** A pack change is being saved: every row, the adds and Create wait for it. */
export const Busy: Story = { args: { addDisabled: true } };

/** The working pack cannot be read: a kept draft copy is the way on. */
export const Unreadable: Story = { args: { readable: false } };

const MIXED_PUZZLES: readonly StoryPackPuzzle[] = [
  {
    id: 'puzzle-count-to-five',
    title: 'Count to five',
    caption: '',
    status: 'published',
  },
  {
    id: 'puzzle-borrowed',
    title: 'Twelve the hard way, by another author',
    caption: '',
    status: 'published',
    open: 'view',
  },
  {
    id: 'puzzle-count-to-nine',
    title: 'Count to nine',
    caption: 'Needs corrections',
    status: 'draft',
  },
  {
    id: 'puzzle-unavailable',
    title: 'Unavailable puzzle',
    caption: '',
    status: 'draft',
    open: null,
  },
];

/**
 * The pack holds puzzles of every standing: the author's own, another
 * author's published one (opening its edition), a draft that needs
 * corrections, and one that has not reached this device.
 */
export const MixedPuzzles: Story = {
  args: { count: MIXED_PUZZLES.length },
  render: (args) =>
    renderInBuilder(args, {
      puzzles: MIXED_PUZZLES,
    }),
};

/** A row's "…" menu: move it up or down, or take it out of the pack. */
export const RowMenu: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole('button', {
        name: 'Move or remove Count to seven',
      })
    );
    const body = within(canvasElement.ownerDocument.body);
    await expect(
      await body.findByRole('menuitem', { name: 'Remove from pack' })
    ).toBeVisible();
  },
};

/** Taking a puzzle out asks first; the puzzle itself stays available. */
export const ConfirmRemove: Story = {
  render: (args) =>
    renderInBuilder(
      args,
      {},
      {
        confirms: () => (
          <ContentPackRemoval
            puzzleId="puzzle-count-to-seven"
            tools={{ run: fn(async () => undefined) }}
            onClose={fn()}
          />
        ),
      }
    ),
};
