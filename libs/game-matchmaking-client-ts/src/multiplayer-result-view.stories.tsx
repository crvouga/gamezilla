import { Badge, type BadgeIntent } from '@pkgs/ui-root-client-ts/badge';
import { P } from '@pkgs/ui-root-client-ts/text';
import { expect, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { MatchmakingScreenView } from './matchmaking-screen-view';
import {
  renderStory,
  STORY_FINISHED_GAME,
  STORY_PARAMETERS,
  StoryAvatar,
  storyArgs,
} from './matchmaking-screen-view.example';
import type { MultiplayerResultShown } from './multiplayer-result-card';

function caption(reason: string, intent: BadgeIntent, change: string) {
  return {
    caption: reason,
    rating: (
      <Badge
        intent={intent}
        tone="subtle"
        label={change === '0' ? 'Rating unchanged' : `Rating ${change}`}
      />
    ),
  };
}

function ratingAfter(before: number, score: string): string {
  if (score === '1') return String(before + 8);
  if (score === '0') return String(before - 8);
  return String(before);
}

function duel(own: string, theirs: string): MultiplayerResultShown['players'] {
  return [
    {
      id: 'white',
      name: 'alice',
      avatar: <StoryAvatar who="alice" size="lg" />,
      score: own,
      winner: own === '1',
      detail: (
        <P variant="caption" tone="secondary">
          {ratingAfter(1500, own)}
        </P>
      ),
    },
    {
      id: 'black',
      name: 'Bob',
      avatar: <StoryAvatar who="bob" size="lg" />,
      score: theirs,
      winner: theirs === '1',
      detail: (
        <P variant="caption" tone="secondary">
          {ratingAfter(1487, theirs)}
        </P>
      ),
    },
  ];
}

const won = (): MultiplayerResultShown => ({
  players: duel('1', '0'),
  tone: 'won',
  title: 'You won',
  ...caption('By resignation.', 'success', '+8'),
});

const meta = {
  id: 'screens-matchmaking-result',
  title: 'Screens/Space/Matchmaking/Result',
  component: MatchmakingScreenView,
  tags: ['autodocs'],
  parameters: STORY_PARAMETERS,
  render: (args) => renderStory({ result: won() })(args),
  args: {
    ...storyArgs(),
    stage: 'finished',
    place: { screen: 'result' },
    game: STORY_FINISHED_GAME,
  },
} satisfies Meta<typeof MatchmakingScreenView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The game is over: the result card over the final board, a rematch or a new opponent under it. */
export const AfterTheGame: Story = {};

/** A rematch offered to the person is the one filled command. */
export const RematchOffered: Story = {
  render: (args) =>
    renderStory({
      result: {
        tone: 'lost',
        players: duel('0', '1'),
        title: 'You lost',
        ...caption(
          'By resignation. Bob offered you a rematch.',
          'destructive',
          '-8'
        ),
      },
    })(args),
  args: { game: { ...STORY_FINISHED_GAME, rematch: 'answer' } },
};

/** A drawn game says so, in its own tone. */
export const Drawn: Story = {
  render: (args) =>
    renderStory({
      result: {
        tone: 'drawn',
        players: duel('½', '½'),
        title: 'The game was drawn',
        ...caption('Drawn by agreement.', 'neutral', '0'),
      },
    })(args),
};

/**
 * An aborted game has no result to rematch and no record to keep: aborted
 * on a missed first move, its board is empty and it has nothing to review.
 */
export const Aborted: Story = {
  render: (args) =>
    renderStory({
      shown: 0,
      result: {
        tone: 'neutral',
        aborted: true,
        title: 'The game was aborted',
        caption: "The first move wasn't made in time.",
      },
    })(args),
  args: {
    game: {
      ...STORY_FINISHED_GAME,
      rematch: 'none',
      record: null,
      moves: { moves: [], shownPly: 0, reviewing: null, heading: 'Column' },
    },
  },
};

/** A watcher reads the result and may step through the moves. */
export const Watching: Story = {
  render: (args) =>
    renderStory({
      watching: true,
      result: {
        tone: 'neutral',
        title: 'alice won',
        caption: 'By resignation.',
      },
    })(args),
  args: {
    game: { ...STORY_FINISHED_GAME, rematch: 'none', newOpponent: false },
  },
};

/** A rematch offered by this person waits calmly for the opponent's answer. */
export const RematchRequested: Story = {
  args: { game: { ...STORY_FINISHED_GAME, rematch: 'offered' } },
};

/** A bigger game finds new players and shows rematch agreement progress. */
export const ManyPlayers: Story = {
  args: {
    title: 'Hearts',
    game: {
      ...STORY_FINISHED_GAME,
      players: 4,
      rematch: 'offered',
      rematchVotes: { agreed: 2, total: 4 },
    },
  },
};

/** Offline: a rematch waits for the connection. */
export const Offline: Story = { args: { online: false } };

/** A new search was refused: finish the other game first. */
export const CommandRefused: Story = {
  args: { error: 'Multiplayer game could not accept that command.' },
};

/** Review a finished game, copy its record, then return to its moves. */
export const OpenMoves: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId('multiplayer-open-moves'));
    await expect(args.onOpen).toHaveBeenCalledWith({ screen: 'moves' });
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Game record' })
    );
    const record = within(
      await canvas.findByRole('dialog', { name: 'Game record' })
    );
    const copy = record.getByTestId('multiplayer-copy-game-record');
    await expect(copy).toBeVisible();
    await userEvent.click(copy);
    await expect(args.commands.copy).toHaveBeenCalledWith(
      STORY_FINISHED_GAME.record?.record
    );
    await userEvent.click(record.getByRole('button', { name: 'Close' }));
    await expect(
      await canvas.findByRole('button', { name: 'Back one move' })
    ).toBeVisible();
  },
};

/** A new game at another clock starts from the search's hub, one row away. */
export const OpenFind: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId('multiplayer-open-find'));
    await expect(args.onOpen).toHaveBeenCalledWith({ screen: 'home' });
    await expect(await canvas.findByTestId('multiplayer-find')).toBeVisible();
  },
};

/** Seeking a new opponent is the result's one filled command. */
export const NewOpponent: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByTestId('multiplayer-new-opponent')
    );
    await expect(args.commands.newOpponent).toHaveBeenCalled();
  },
};

/** The person lost on time: the result, the rating it cost, and a rematch to offer. */
export const LostOnTime: Story = {
  render: (args) =>
    renderStory({
      result: {
        tone: 'lost',
        players: duel('0', '1'),
        title: 'You lost',
        ...caption('Red ran out of time.', 'destructive', '-9'),
      },
    })(args),
};
