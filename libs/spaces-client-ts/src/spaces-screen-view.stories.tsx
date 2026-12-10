import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import type { SpaceCardData } from './space-card-view';
import { SpacesScreenView } from './spaces-screen-view';
import {
  FRIEND_SPACE,
  GAMES,
  HOSTED_SPACE,
  JOINED_SPACE,
  LOBBY_SPACES,
  LONG_SPACE,
  SECOND_HOSTED_SPACE,
  STOPPED_SPACES,
} from './spaces-story.example';
import { StoppedSpacesView } from './stopped-spaces-section';

const STORY_NOW_MS = 1_700_000_000_000;
const minutesAgo = (minutes: number): string =>
  new Date(STORY_NOW_MS - minutes * 60_000).toISOString();

const STORY_LOBBY_SPACES: readonly SpaceCardData[] = LOBBY_SPACES.map(
  (space, index) => ({
    ...space,
    gameTitle: GAMES[index % GAMES.length]?.title ?? null,
    startedAt: minutesAgo((index + 1) * 12),
    canStop: space.hostedByViewer,
    canRename: space.hostedByViewer,
    canLeave: !space.hostedByViewer && index === 2,
  })
);

const meta = {
  id: 'screens-spaces-home',
  title: 'Screens/Space/Enter and leave/Spaces home',
  component: SpacesScreenView,
  tags: ['autodocs'],
  parameters: {
    appRouter: true,
    controls: { exclude: ['spaces', 'notice', 'cardActions'] },
  },
  args: {
    status: 'ready',
    hostedCount: 2,
    spaces: STORY_LOBBY_SPACES,
    onStartSpace: fn(() => Promise.resolve()),
    onOpenSpace: fn(),
    cardActions: {
      onStop: fn(),
      onLeave: fn(),
      onRename: fn(),
      onCopyLink: fn(() => Promise.resolve()),
    },
  },
} satisfies Meta<typeof SpacesScreenView>;
export default meta;
type Story = StoryObj<typeof meta>;

/**
 * An active person's lobby: under "Hosting 2 spaces" the one open here
 * and their other (both "Open"), then under "Shared with you" four
 * friends' spaces, from filling up to "No one else here", each "Join". Every
 * space wears its own mark (its colour and initial), the host's face is
 * secondary, and every row has the same anatomy: name, host and guests,
 * with what pressing it does at its trailing edge.
 */
export const Populated: Story = {};

/** Local data has not answered yet: one activity indicator, never "No spaces yet". */
export const Loading: Story = {
  args: { status: 'loading', hostedCount: 0, spaces: [] },
};

/** The lobby has answered with nothing: the empty state offers to start one. */
export const Empty: Story = { args: { hostedCount: 0, spaces: [] } };

/**
 * Spaces to join but none hosted: no "Hosting" group, only "Shared with
 * you"; a lone card spans the row on a wide screen.
 */
export const JoinableOnly: Story = {
  args: { hostedCount: 0, spaces: [JOINED_SPACE] },
};

/** Hosting more than one space (kept after paid access ended). */
export const HostingSeveral: Story = {
  args: {
    hostedCount: 2,
    spaces: [HOSTED_SPACE, SECOND_HOSTED_SPACE, LONG_SPACE],
  },
};

/**
 * Stopped spaces are never deleted: the host finds them under "Stopped
 * spaces", folded away until asked for. Opening the section lists them.
 */
export const WithStoppedSpaces: Story = {
  render: (args) => (
    <SpacesScreenView
      {...args}
      stopped={<StoppedSpacesView spaces={STOPPED_SPACES} onOpenSpace={fn()} />}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const section = await canvas.findByRole('button', {
      name: 'Stopped spaces (2)',
    });
    await expect(section).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(section);
    await expect(section).toHaveAttribute('aria-expanded', 'true');
    await expect(await canvas.findByText('Chess with Robin')).toBeVisible();
  },
};

/** A long name gets two lines; a long host name ends in an ellipsis. */
export const LongContent: Story = {
  args: { hostedCount: 0, spaces: [LONG_SPACE, JOINED_SPACE] },
};

/** A refused create / end / leave floats over the lobby, naming the way to retry. */
export const WithRefusedChange: Story = {
  render: (args) => (
    <SpacesScreenView
      {...args}
      notice={
        <Notice tone="error">
          Your space couldn't be started. Press New space to try again.
        </Notice>
      }
    />
  ),
};

/** Pressing a card opens that space; the header action starts a new one. */
export const OpenAndCreate: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByTestId(Handles.spaceCard('robin_42'))
    );
    await expect(args.onOpenSpace).toHaveBeenCalledWith(FRIEND_SPACE.spaceId);
    await userEvent.click(await canvas.findByTestId(Handles.spaceStart));
    await expect(args.onStartSpace).toHaveBeenCalled();
  },
};
