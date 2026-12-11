import { StoryCountingPlayer } from '@libs/puzzle-workspace-client-ts/content-story.example';
import { KeyRoundIcon } from '@pkgs/ui-root-client-ts/icons';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import {
  ContentEditionScreenView,
  type ContentEditionScreenViewProps,
  type ContentEditionSummary,
} from './content-edition-screen-view';
import {
  ContentPackOverviewView,
  type ContentPackOverviewViewProps,
  type ContentPackProgress,
} from './content-pack-overview';
import { StoryStartAttempt } from './content-story.example';

const PUZZLE: ContentEditionSummary = {
  id: '7c1e0a00-0000-4000-8000-000000000001',
  documentId: '7c1e0a00-0000-4000-8000-0000000000d1',
  kind: 'puzzle',
  title: 'Count to seven',
  difficulty: 'Easy',
  description: 'Reach seven exactly, one or two steps at a time.',
};

const PACK: ContentEditionSummary = {
  id: '7c1e0a00-0000-4000-8000-000000000003',
  documentId: '7c1e0a00-0000-4000-8000-0000000000d3',
  kind: 'pack',
  title: 'Weekend counts',
  difficulty: '',
  description: 'Three puzzles that get harder.',
};

const NUMBERED_PACK: ContentEditionSummary = {
  id: '7c1e0a00-0000-4000-8000-000000000004',
  documentId: '7c1e0a00-0000-4000-8000-0000000000d4',
  kind: 'pack',
  title: 'Dock',
  difficulty: '',
  description: 'Twelve warehouse puzzles, in order.',
};

type PackPuzzle = ContentPackProgress['items'][number];

function packPuzzle(
  title: string,
  status: PackPuzzle['status'],
  index: number
): PackPuzzle {
  return {
    puzzleId: `7c1e0a00-0000-4000-8000-0000000001${String(index).padStart(2, '0')}`,
    revisionId: `7c1e0a00-0000-4000-8000-0000000002${String(index).padStart(2, '0')}`,
    title,
    status,
    attemptId: status === 'unplayed' ? null : `attempt-${index}`,
  };
}

function packOf(
  items: readonly PackPuzzle[],
  next: PackPuzzle | null,
  total: number = items.length
): ContentPackProgress {
  const completedCount = items.filter(
    (item) => item.status === 'completed'
  ).length;
  return {
    items: [...items],
    completedCount,
    total,
    complete: total > 0 && completedCount === total,
    next,
  };
}

const COUNTING_PUZZLES = [
  packPuzzle('Count to five', 'completed', 1),
  packPuzzle('Count to seven', 'in-progress', 2),
  packPuzzle('Count to nine', 'unplayed', 3),
];

const COUNTING_PACK = packOf(COUNTING_PUZZLES, COUNTING_PUZZLES[1] ?? null);

const DOCK_PUZZLES = Array.from({ length: 12 }, (_, index) =>
  packPuzzle(
    `Dock ${String(index + 1).padStart(2, '0')}`,
    index < 3 ? 'completed' : 'unplayed',
    index + 1
  )
);

const DOCK_PACK = packOf(DOCK_PUZZLES, DOCK_PUZZLES[3] ?? null);

type PackBodyParameters = Partial<
  Omit<ContentPackOverviewViewProps, 'onRetry' | 'onOpen'>
>;

function render(
  args: ContentEditionScreenViewProps,
  body: PackBodyParameters = {}
) {
  return (
    <ContentEditionScreenView
      {...args}
      startAttempt={
        <StoryStartAttempt
          continuing={args.edition?.id === PUZZLE.id && args.canEdit}
          disabled={!args.available}
        />
      }
      body={
        args.edition?.kind === 'pack' ? (
          <ContentPackOverviewView
            pack={
              'pack' in body
                ? (body.pack ?? null)
                : args.edition.id === NUMBERED_PACK.id
                  ? DOCK_PACK
                  : COUNTING_PACK
            }
            loading={body.loading ?? false}
            nextPack={body.nextPack ?? null}
            failure={body.failure ?? null}
            onRetry={fn()}
            onOpen={fn()}
          />
        ) : (
          <StoryCountingPlayer state="0 of 7" disabled />
        )
      }
    />
  );
}

const meta = {
  id: 'screens-puzzle-packs-edition',
  title: 'Screens/Space/Puzzle packs/Edition',
  component: ContentEditionScreenView,
  tags: ['autodocs'],
  render: (args) => render(args),
  parameters: {
    appRouter: true,
    controls: {
      exclude: ['edition', 'playDenial', 'startAttempt', 'body'],
    },
  },
  args: {
    edition: PUZZLE,
    available: true,
    canEdit: false,
    onEditWorkingDraft: fn(),
    onReturnToLibrary: fn(),
  },
} satisfies Meta<typeof ContentEditionScreenView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A published puzzle: its preview and a new attempt to start. */
export const Puzzle: Story = {};

/** Its author also sees the way back into the working draft. */
export const Owner: Story = { args: { canEdit: true } };

/** Withdrawn: no new attempts, saved ones continue from the library. */
export const Withdrawn: Story = { args: { available: false } };

/** A pack: its puzzles as numbered tiles and the person's progress through them. */
export const Pack: Story = { args: { edition: PACK } };

const DONE_PACK = packOf(
  COUNTING_PUZZLES.map((item) => ({ ...item, status: 'completed' as const })),
  null
);

/** Every puzzle in the pack is solved: celebrated, and the next pack leads. */
export const PackCompleted: Story = {
  args: { edition: PACK },
  render: (args) =>
    render(args, {
      pack: DONE_PACK,
      nextPack: { title: 'The long count', onOpen: fn() },
    }),
};

/** The last unfinished pack is solved: celebrated, with no next pack to offer. */
export const LastPackCompleted: Story = {
  args: { edition: PACK },
  render: (args) => render(args, { pack: DONE_PACK }),
};

/** A pack nobody has started: an empty bar and Play on its first puzzle. */
export const PackNotStarted: Story = {
  args: { edition: PACK },
  render: (args) => {
    const items = COUNTING_PUZZLES.map((item) => ({
      ...item,
      status: 'unplayed' as const,
      attemptId: null,
    }));
    return render(args, { pack: packOf(items, items[0] ?? null) });
  },
};

/** Some of the pack's puzzles have not reached this device yet: said, with what is here. */
export const PackPartlyArrived: Story = {
  args: { edition: PACK },
  render: (args) =>
    render(args, {
      pack: packOf(
        COUNTING_PUZZLES.slice(0, 2),
        COUNTING_PUZZLES[1] ?? null,
        3
      ),
    }),
};

/** A pack published with no puzzles in it: nothing to play, and the way back. */
export const PackEmpty: Story = {
  args: { edition: PACK },
  render: (args) => render(args, { pack: packOf([], null) }),
};

/** The pack's puzzles are still arriving: one activity indicator. */
export const PackLoading: Story = {
  args: { edition: PACK },
  render: (args) => render(args, { loading: true }),
};

/** The pack itself cannot be read on this device: reconnect and open it again. */
export const PackUnavailable: Story = {
  args: { edition: PACK },
  render: (args) => render(args, { pack: null }),
};

/** A puzzle opened from the pack did not start: the reason, with its retry. */
export const PackPlayFailed: Story = {
  args: { edition: PACK },
  render: (args) =>
    render(args, {
      failure: 'The attempt could not be saved. Try starting again.',
    }),
};

/**
 * An ordered pack whose puzzles are only numbered: a grid of numbered tiles,
 * a check on each solved puzzle and the next one filled.
 */
export const NumberedPack: Story = {
  args: { edition: NUMBERED_PACK },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const tiles = await canvas.findAllByRole('button', {
      name: /^\d+\. Dock \d+, /,
    });
    await expect(tiles).toHaveLength(12);
    await expect(tiles[3]).toHaveAttribute('aria-current', 'true');
  },
};

/** Someone who may not play sees why instead of the preview. */
export const PlayDenied: Story = {
  args: {
    playDenial: {
      icon: KeyRoundIcon,
      title: 'Sign in to play community puzzles',
      body: 'Your attempts are saved to your account.',
      action: { label: 'Sign in', onPress: fn() },
      dataSet: { testid: 'permission-denial', reason: 'requires_account' },
    },
  },
};

/** The edition has not reached this device; the way back is offered. */
export const Missing: Story = { args: { edition: null } };

/** Long titles and descriptions wrap without pushing the layout apart. */
export const LongContent: Story = {
  args: {
    edition: {
      ...PUZZLE,
      title: 'Count all the way to ninety-nine without overshooting even once',
      difficulty: 'Very difficult, for patient counters',
      description:
        'A long description that keeps going to show how the aside behaves when an author writes a paragraph instead of a sentence about their puzzle.',
    },
  },
};

/** The author opens the working draft from the edition. */
export const EditWorkingDraft: Story = {
  args: { canEdit: true },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByTestId('content-edit-working-draft')
    );
    await expect(args.onEditWorkingDraft).toHaveBeenCalled();
  },
};
