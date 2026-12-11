import { expect, userEvent, waitFor, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import {
  COUNT_TO_SEVEN,
  COUNTING_STARTER,
  LIBRARY_STORY_ARGS,
  LIBRARY_STORY_EMPTY,
  LIBRARY_STORY_PARAMETERS,
  withLibraryConnection,
} from './content-library-story.example';
import { PuzzlePacksHomeScreenView } from './puzzle-packs-home-screen-view';
import {
  MANY_STARTER_PACKS,
  PagedPacksExample,
} from './puzzle-packs-paging.example';

const meta = {
  id: 'screens-puzzle-packs-home',
  title: 'Screens/Space/Puzzle packs/Home',
  component: PuzzlePacksHomeScreenView,
  tags: ['autodocs'],
  parameters: LIBRARY_STORY_PARAMETERS,
  args: LIBRARY_STORY_ARGS,
} satisfies Meta<typeof PuzzlePacksHomeScreenView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Play puzzles: the game's packs with how far along each is, then what others published. */
export const Populated: Story = {};

/** The stored library has not been read yet: one activity indicator. */
export const Loading: Story = { args: { status: 'loading' } };

/** Nothing at all yet: no packs and nothing published, so the one empty state with its art. */
export const Empty: Story = {
  args: { ...LIBRARY_STORY_EMPTY, bundledPacks: [] },
};

/** A first visit: only the shipped packs; no empty art under a list that has rows. */
export const StarterPacksOnly: Story = { args: LIBRARY_STORY_EMPTY };

/** A long list of packs, scrolled to its end with nothing more to load: no spinner. */
export const EndOfList: Story = {
  args: { bundledPacks: MANY_STARTER_PACKS },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId('content-starter-packs');
    await expect(canvas.queryByTestId('content-more-published')).toBeNull();
  },
};

/** More published puzzles and packs wait on a further page: a spinner ends the list. */
export const MorePages: Story = {
  args: { more: { owned: false, attempts: false, published: true } },
};

/** The next page is arriving under a list that has rows: the spinner, never the empty art. */
export const LoadingMore: Story = {
  tags: ['settles-elsewhere'],
  args: {
    bundledPacks: MANY_STARTER_PACKS,
    published: [],
    syncing: true,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByTestId('content-more-published')
    ).toBeVisible();
    await expect(canvas.queryByText('No published puzzles yet')).toBeNull();
  },
};

/** Scrolling loads each page ahead of the end; the spinner goes after the last page. */
export const LoadsAsYouScroll: Story = {
  render: () => <PagedPacksExample />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId('content-more-published');
    await waitFor(async () => {
      const spinner = canvas.queryByTestId('content-more-published');
      spinner?.scrollIntoView();
      await expect(spinner).toBeNull();
    });
    await expect(canvas.queryByText('No published puzzles yet')).toBeNull();
  },
};

/** Syncing failed while online: the packs stay playable, reconnect retries. */
export const Failed: Story = {
  decorators: [
    withLibraryConnection({
      online: true,
      lastError: 'The server did not answer. Your changes are kept.',
    }),
  ],
};

/** Offline: the shipped packs and saved work stay on the device. */
export const Offline: Story = {
  decorators: [withLibraryConnection({ online: false, lastError: null })],
};

/** A published puzzle could not be started: why, with its retry, floating over the screen. */
export const PlayFailed: Story = {
  args: { playFailure: 'The attempt could not be saved. Try starting again.' },
};

/** Long pack names and descriptions wrap inside their rows. */
export const LongContent: Story = {
  args: {
    bundledPacks: [
      {
        ...COUNTING_STARTER,
        id: 'bundled-long',
        document_id: 'bundled-long',
        kind: 'pack',
        title: 'A starter pack whose name runs well past the end of its row',
        description:
          'A long description that keeps going to show how the caption behaves when an author writes a paragraph.',
        difficulty: '',
      },
    ],
    published: [
      {
        ...COUNT_TO_SEVEN,
        title:
          'Count all the way to ninety-nine without overshooting even once',
        description:
          'A long description that keeps going to show how the caption behaves when an author writes a paragraph instead of a sentence.',
        difficulty: 'Very difficult',
      },
    ],
  },
};

/** Pressing a pack opens its grid of puzzles. */
export const OpenPack: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const pack = COUNTING_STARTER;
    await userEvent.click(
      await canvas.findByTestId(`content-bundled-${pack.document_id}`)
    );
    await expect(args.onOpenEdition).toHaveBeenCalledWith(pack.id);
  },
};

/** Pressing a published puzzle on its own goes straight to its board. */
export const PlayPublished: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByTestId(`content-published-${COUNT_TO_SEVEN.id}`)
    );
    await expect(args.onPlay).toHaveBeenCalledWith(COUNT_TO_SEVEN.id);
  },
};

/** Bringing the spinner into view asks for the next page. */
export const LoadMore: Story = {
  args: { more: { owned: false, attempts: false, published: true } },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const spinner = await canvas.findByTestId('content-more-published');
    spinner.scrollIntoView();
    await waitFor(() => expect(args.onMorePublished).toHaveBeenCalled());
  },
};
