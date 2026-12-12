import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { MatchmakingScreenView } from './matchmaking-screen-view';
import {
  renderStory,
  SPEED_RATINGS,
  STORY_FINISHED_GAME,
  STORY_PARAMETERS,
  storyArgs,
} from './matchmaking-screen-view.example';

const meta = {
  id: 'screens-matchmaking-ratings',
  title: 'Screens/Space/Matchmaking/Your ratings',
  component: MatchmakingScreenView,
  tags: ['autodocs'],
  parameters: STORY_PARAMETERS,
  render: (args) => renderStory()(args),
  args: {
    ...storyArgs(),
    stage: 'idle',
    place: { screen: 'ratings', from: 'home' },
  },
} satisfies Meta<typeof MatchmakingScreenView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A game with one rating, still provisional: the quiet "?" and what it means. */
export const GameRating: Story = {
  args: { ratings: [{ pool: 'game', rating: 1512, games: 7 }] },
};

/** A game with clock choices: one rating per speed. */
export const PerSpeed: Story = {
  args: { title: 'Chess', ratings: SPEED_RATINGS },
};

/** A settled rating has no "?" and counts its rated games. */
export const Settled: Story = {
  args: { ratings: [{ pool: 'game', rating: 1688, games: 240 }] },
};

/** After a game: the ratings are one row from its result. */
export const AfterTheGame: Story = {
  args: {
    title: 'Chess',
    stage: 'finished',
    place: { screen: 'ratings', from: 'result' },
    game: STORY_FINISHED_GAME,
    ratings: SPEED_RATINGS,
  },
};

/** Offline: the ratings this device holds are still shown. */
export const Offline: Story = { args: { online: false } };

/** No rated game played yet: the starting rating, provisional, and how many games settle it. */
export const NoRatedGamesYet: Story = {
  args: { ratings: [{ pool: 'game', rating: 1500, games: 0 }] },
};
