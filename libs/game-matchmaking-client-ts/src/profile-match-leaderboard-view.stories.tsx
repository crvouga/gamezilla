import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { expect, fn, userEvent, within } from 'storybook/test';
import {
  createJSXDecorator,
  type Meta,
  type StoryObj,
} from 'storybook-solidjs-vite';
import { POPULATED_LEADERBOARD } from './profile-match-leaderboard.example';
import { ProfileMatchLeaderboardView } from './profile-match-leaderboard-view';

const onProfile = createJSXDecorator((Story) => (
  <StackVertical padding="lg">
    <Story />
  </StackVertical>
));

const meta = {
  id: 'profile-match-leaderboard',
  title: 'Screens/Profile/Match leaderboard',
  tags: ['autodocs', 'viewport-responsive'],
  decorators: [onProfile],
  component: ProfileMatchLeaderboardView,
  parameters: { appRouter: true },
  args: {
    myId: 'mika',
    name: (person) => person,
    state: {
      kind: 'ready',
      notice: null,
      values: { entries: [], games: [] },
    },
    onRetry: fn(),
    onFindMatch: fn(),
  },
} satisfies Meta<typeof ProfileMatchLeaderboardView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Nobody to rank yet: why, and where to play a first match. */
export const Empty: Story = {};
export const Downloading: Story = {
  args: { state: { kind: 'not_downloaded', sync: 'downloading' } },
};
/** Offline before the results first downloaded: worded as in the match activity. */
export const NotOnThisDevice: Story = {
  args: { state: { kind: 'not_downloaded', sync: 'offline' } },
};
export const Failed: Story = {
  args: { state: { kind: 'not_downloaded', sync: 'failed' } },
  play: async ({ canvasElement, args }) => {
    const section = within(canvasElement).getByTestId(
      'profile-match-leaderboard'
    );
    await userEvent.click(within(section).getByRole('button'));
    await expect(args.onRetry).toHaveBeenCalledOnce();
  },
};
export const TiedLeaders: Story = {
  args: {
    state: {
      kind: 'ready',
      notice: null,
      values: {
        games: [],
        entries: [
          { person: 'juniper', rank: 1, wins: 4, games: 10 },
          { person: 'mika', rank: 1, wins: 4, games: 15 },
          { person: 'sasha', rank: 3, wins: 2, games: 5 },
          { person: 'avery', rank: 4, wins: 0, games: 3 },
        ],
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('listitem')).toHaveLength(3);
    await expect(canvas.getByTestId('profile-standing-mika')).toHaveTextContent(
      'You'
    );
    await userEvent.click(
      canvas.getByRole('button', { name: 'Show more players' })
    );
    await expect(canvas.getAllByRole('listitem')).toHaveLength(4);
    await expect(
      canvas.getByTestId('profile-standing-avery')
    ).toHaveTextContent('0 wins');
  },
};

/** Several games played: a game picker over the standings, all games first. */
export const PerGame: Story = {
  args: { state: POPULATED_LEADERBOARD },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('profile-leaderboard-game')).toBeVisible();
    await expect(canvas.getByTestId('profile-standing-mika')).toHaveTextContent(
      'You'
    );
  },
};

/** Offline with results saved earlier: the standings, and when they were saved. */
export const SavedOffline: Story = {
  args: {
    state:
      POPULATED_LEADERBOARD.kind === 'ready'
        ? {
            ...POPULATED_LEADERBOARD,
            notice: { kind: 'offline', validatedAt: '2026-11-30T07:30:00Z' },
          }
        : POPULATED_LEADERBOARD,
  },
};

/** An account that may not see match results is told so. */
export const Denied: Story = { args: { state: { kind: 'denied' } } };
