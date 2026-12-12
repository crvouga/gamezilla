import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import {
  expectSpaceBarActions,
  type SpaceMatrix,
} from '../../storybook/fixtures/space-story-globals';
import {
  SPACE_STORY_VIEWPOINTS,
  type SpaceStoryViewpoint,
  spaceStoryViewpointOf,
} from '../../storybook/fixtures/space-story-viewpoint';
import { SpaceLauncher } from './index';
import SpaceLauncherExample, {
  SPACE_EXAMPLE_LAUNCHER_GAMES,
  type SpaceLauncherExampleProps,
} from './space-launcher.example';

type Args = Omit<SpaceLauncherExampleProps, 'viewpoint'>;

const meta = {
  id: 'space-choosing',
  title: 'Templates/Space/SpaceLauncher',
  component: SpaceLauncher,
  tags: ['autodocs', 'viewport-responsive'],
  args: {
    onBack: fn(),
    onMembers: fn(),
    onSettings: fn(),
    onMinimize: fn(),
    onLeave: fn(),
    onStop: fn(),
    onPersonAction: fn(),
    onChoose: fn(),
    onAction: fn(),
  },
  parameters: { layout: 'fullscreen', controls: { disable: true } },
  render: (args, { globals }) => (
    <SpaceLauncherExample
      {...args}
      viewpoint={spaceStoryViewpointOf(globals)}
    />
  ),
} satisfies Meta<Args>;
export default meta;

type Story = StoryObj<Args>;

async function expectTileBoards(canvasElement: HTMLElement): Promise<void> {
  for (const game of SPACE_EXAMPLE_LAUNCHER_GAMES) {
    const tile = canvasElement.querySelector(
      `[data-component="GameTile"][data-motif="${game.motif}"]`
    );
    await expect(tile).toHaveAttribute('aria-hidden', 'true');
    const board = tile?.querySelector('svg');
    await expect(board).toBeVisible();
    await expect(
      board?.querySelectorAll('rect, circle, path, line').length
    ).toBeGreaterThan(1);
  }
}

async function expectHostPicks(
  args: Args,
  canvasElement: HTMLElement
): Promise<void> {
  const canvas = within(canvasElement);
  const games = within(canvas.getByRole('region', { name: 'Games' }));
  await expect(
    canvas.getByRole('heading', { name: 'Pick a game for 2 players' })
  ).toBeVisible();
  await expect(
    games.getByRole('button', { name: /Hearts/ })
  ).toHaveAccessibleName(/2 players \+ 2 bots/);
  await userEvent.click(games.getByRole('button', { name: /Light Cycles/ }));
  await expect(args.onChoose).toHaveBeenCalledWith('light-cycles');
  await userEvent.click(
    canvas.getByRole('button', { name: /Play Chess puzzles/ })
  );
  await expect(args.onAction).toHaveBeenCalled();
}

async function expectGuestWatches(canvasElement: HTMLElement): Promise<void> {
  const canvas = within(canvasElement);
  await expect(
    canvas.getByRole('heading', { name: 'bob is choosing a game' })
  ).toBeVisible();
  await expect(
    canvas.getByRole('button', { name: /Hearts/ })
  ).toHaveAccessibleName(/2 players \+ 2 bots/);
  await expect(canvas.getByRole('button', { name: /^Chess/ })).toHaveAttribute(
    'aria-disabled',
    'true'
  );
}

async function expectFollowing(
  args: Args,
  canvasElement: HTMLElement,
  viewpoint: SpaceStoryViewpoint
): Promise<void> {
  const canvas = within(canvasElement);
  const heading = viewpoint.paused
    ? 'Waiting to reconnect'
    : viewpoint.seat === 'host'
      ? 'Watching game selection'
      : 'bob is choosing a game';
  await expect(canvas.getByRole('heading', { name: heading })).toBeVisible();
  await expect(canvas.getByRole('button', { name: /Hearts/ })).toBeDisabled();
  await expect(
    canvas.queryByRole('button', { name: /Play Chess puzzles/ })
  ).toBeNull();
  await expect(args.onChoose).not.toHaveBeenCalled();
}

/**
 * bob's space while bob chooses a game, seen from the toolbar's viewpoint.
 * The host chooses: every tile is selectable, ana's suggestion is marked,
 * Hearts says how bots fill its seats, solo games say so, and tapping a
 * game opens its setup. A guest watches, exactly as in the app's space
 * home: the tiles only show, with how many each seats, and nothing offers
 * the host's bots. A device that follows another, or waits on an offline
 * host, sees the same tiles disabled. The game toolbar does not apply.
 */
export const Screen: Story = {
  parameters: {
    spaceMatrix: {
      games: ['light-cycles'],
      viewpoints: SPACE_STORY_VIEWPOINTS,
    } satisfies SpaceMatrix,
  },
  play: async ({ args, canvasElement, globals }) => {
    const viewpoint = spaceStoryViewpointOf(globals);
    await expectTileBoards(canvasElement);
    if (viewpoint.readOnly)
      await expectFollowing(args, canvasElement, viewpoint);
    else if (viewpoint.can.chooseGame)
      await expectHostPicks(args, canvasElement);
    else await expectGuestWatches(canvasElement);
    await expectSpaceBarActions(canvasElement, viewpoint);
  },
};
