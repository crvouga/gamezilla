import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { ProfileMatchLeaderboardView } from './profile-match-leaderboard-view';

const meta = {
  id: 'profile-match-leaderboard',
  title: 'Screens/Profile/Match leaderboard',
  tags: ['autodocs', 'viewport-responsive'],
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
  },
} satisfies Meta<typeof ProfileMatchLeaderboardView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {};
export const Downloading: Story = {
  args: { state: { kind: 'not_downloaded', sync: 'downloading' } },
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
