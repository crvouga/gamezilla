import { expect, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import {
  CREATE_DENIAL,
  LIBRARY_STORY_ARGS,
  LIBRARY_STORY_EMPTY,
  LIBRARY_STORY_PARAMETERS,
  SIGN_IN_DENIAL,
} from './content-library-story.example';
import { PuzzlePacksHomeScreenView } from './puzzle-packs-home-screen-view';

const meta = {
  id: 'screens-puzzle-packs-home-creations',
  title: 'Screens/Space/Puzzle packs/Home creations',
  component: PuzzlePacksHomeScreenView,
  parameters: LIBRARY_STORY_PARAMETERS,
  args: { ...LIBRARY_STORY_ARGS, place: { screen: 'creations' } },
} satisfies Meta<typeof PuzzlePacksHomeScreenView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Build puzzles: making a puzzle or a pack, then the person's drafts. */
export const Populated: Story = {};

/** Nothing built yet: the create rows, then what to do. */
export const Empty: Story = { args: LIBRARY_STORY_EMPTY };

/** More of the person's own content waits on a further page. */
export const MorePages: Story = {
  args: { more: { owned: true, attempts: false, published: false } },
};

/** Drafts are still arriving and none is here yet: a spinner, not the empty art. */
export const Syncing: Story = {
  args: { ...LIBRARY_STORY_EMPTY, syncing: true },
};

/** Someone signed out: creating and their own content are behind sign-in. */
export const Denied: Story = {
  args: {
    drafts: [],
    playtests: [],
    personalDenial: SIGN_IN_DENIAL,
    createDenial: CREATE_DENIAL,
  },
};

/** A puzzle draft is being made: its row spins and every other row waits. */
export const Creating: Story = {
  args: { create: { status: 'creating', kind: 'puzzle' } },
};

/** Creating was refused: the reason floats over the screen with its retry. */
export const CreateFailed: Story = {
  args: {
    create: {
      status: 'failed',
      kind: 'pack',
      message: 'The draft could not be created. Try again.',
    },
  },
};

/** Pressing a create row asks for a draft of its kind. */
export const CreatePack: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId('content-create-pack'));
    await expect(args.onCreate).toHaveBeenCalledWith('pack');
  },
};

/** Pressing a draft opens its builder. */
export const OpenDraft: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByTestId('content-draft-doc-draft-1')
    );
    await expect(args.onOpenDraft).toHaveBeenCalledWith('doc-draft-1');
  },
};

/** The playtests row opens the practice runs of the person's drafts. */
export const OpenPlaytests: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByTestId('content-library-tab-playtests')
    );
    await expect(args.onOpen).toHaveBeenCalledWith({ screen: 'playtests' });
  },
};
