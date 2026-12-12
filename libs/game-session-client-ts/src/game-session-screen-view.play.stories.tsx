import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { onBoard, onReview } from './game-frame-board.example';
import { FRAME_NO_PLAY } from './game-frame-empty';
import {
  AVERY,
  BOT,
  FRAME_CONTROLS_EXCLUDE,
  frameArgs,
  FRAME_HELD as HELD,
  JORDAN,
  MID_GAME_MOVES,
  MID_GAME_RECORD,
  MORGAN,
  OPPONENT_TURN_MOVES,
  PEOPLE,
  FRAME_PLAYING as PLAYING,
  person,
  playSeat,
  record,
  seat,
  status,
  WATCHED_LINEUP,
  YOUR_TURN_MOVES,
  YOUR_TURN_RECORD,
} from './game-frame-story.example';
import type { FrameCoach } from './game-frame-view-types';
import type { GameSessionScreenViewProps } from './game-session-screen-view';
import { PlayBotsScreenView } from './play-bots-screen-view';
import { PlayFriendScreenView } from './play-friend-screen-view';

const meta = {
  id: 'screens-game-sessions-stage',
  title: 'Screens/Space/Game sessions/Stage',
  component: PlayFriendScreenView,
  tags: ['autodocs', 'viewport-native-height'],
  parameters: {
    appRouter: true,
    controls: { exclude: FRAME_CONTROLS_EXCLUDE },
  },
  args: { ...frameArgs(), ...PLAYING },
  render: (args) => onBoard(MID_GAME_MOVES)(args),
} satisfies Meta<typeof PlayFriendScreenView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const YourTurn: Story = {
  args: { record: record(YOUR_TURN_RECORD) },
  render: (args) => onBoard(YOUR_TURN_MOVES)(args),
};

/** The viewer's turn early on: a short list of three moves each. */
export const EarlyTurn: Story = {
  args: { record: record(MID_GAME_RECORD.slice(0, 6)) },
  render: (args) => onBoard(MID_GAME_MOVES.slice(0, 6))(args),
};

/** Before the first move: the moves card says there are none yet. */
export const NoMovesYet: Story = {
  args: { record: record([]) },
  render: (args) => onBoard([])(args),
};

/** The opponent's turn: the turn line breathes while they think, and their strip is the active one. */
export const OpponentsTurn: Story = {
  render: (args) => onBoard(OPPONENT_TURN_MOVES)(args),
  args: {
    record: record(MID_GAME_RECORD.slice(0, 7)),
    status: status({
      description: 'Yellow diamond to move.',
      emphasis: 'thinking',
    }),
    table: {
      shape: 'strip',
      near: playSeat(AVERY),
      others: [playSeat(JORDAN, { deciding: true })],
    },
  },
};

/** A timed game: each seat carries its clock, the running one highlighted. */
export const Timed: Story = {
  args: {
    status: status({ minutes: 5, increment: 3 }),
    table: {
      shape: 'strip',
      near: playSeat(
        seat('white', person('avery'), 'avery', {
          value: '4:12',
          active: true,
        }),
        { deciding: true }
      ),
      others: [
        playSeat(
          seat('black', person('jordan'), 'jordan_plays', {
            value: '3:58',
            active: false,
          })
        ),
      ],
    },
  },
};

const BOT_LINEUP = 'Red circle: avery. Yellow diamond: Bot (medium).';

function companion(mine: boolean): FrameCoach {
  return {
    line: {
      message: mine ? 'Your move.' : 'Thinking about its move…',
      mood: mine ? 'calm' : 'thinking',
      contextKey: `story:${String(mine)}`,
      hushed: true,
    },
    canHint: false,
    onHint: fn(),
  };
}

/**
 * Playing a bot: the opponent's seat shows the bot and its level, and the
 * coach sits beside the board. A draw needs two people, so no draw is
 * offered.
 */
export const AgainstBot: Story = {
  args: {
    coach: companion(true),
    status: status({ lineup: BOT_LINEUP }),
    table: {
      shape: 'strip',
      near: playSeat(AVERY, { deciding: true }),
      others: [playSeat(BOT)],
    },
    play: { ...FRAME_NO_PLAY, canResign: true },
  },
  render: (args) => onBoard(MID_GAME_MOVES, PlayBotsScreenView)(args),
};

/** Someone in the space without a seat watches: the watching bar sits under everything. */
export const Watching: Story = {
  args: {
    viewerSide: null,
    watchers: 3,
    status: status({ lineup: WATCHED_LINEUP, emphasis: 'neutral' }),
    table: {
      shape: 'strip',
      near: playSeat(MORGAN, { deciding: true }),
      others: [playSeat(JORDAN)],
    },
    play: FRAME_NO_PLAY,
  },
};

/** A bigger table: the other seats sit above the board as a rail of chips. */
export const FourSeats: Story = {
  render: (args) => onBoard(MID_GAME_MOVES)(args),
  args: {
    sides: ['white', 'black', 'red', 'blue'],
    status: status({
      lineup:
        'Red circle: avery. Yellow diamond: jordan_plays. Third seat: morgan. Fourth seat: robin.',
      description: 'Secret choices: 2 of 3 made. Make yours on the board.',
      plainTurn: false,
    }),
    table: {
      shape: 'rail',
      near: playSeat(AVERY, { choosing: true, deciding: true }),
      others: [
        playSeat(JORDAN, {
          committed: true,
          stat: { label: 'Points', value: '12' },
        }),
        playSeat(seat('red', person('morgan'), 'morgan'), {
          committed: true,
          state: { kind: 'reconnecting', label: 'Away' },
        }),
        playSeat(seat('blue', person('robin'), 'robin'), {
          state: { kind: 'out', label: 'Out' },
        }),
      ],
    },
  },
};

/** A draw is on offer to the viewer: agreeing or declining is asked for right here. */
export const DrawOffered: Story = {
  args: {
    play: {
      ...FRAME_NO_PLAY,
      drawOffered: true,
      drawOfferer: { person: PEOPLE.jordan, plainName: 'jordan_plays' },
      canAnswerDraw: true,
      canResign: true,
    },
  },
};

/** The opponent left: after a minute away the viewer may claim the win. */
export const OpponentAway: Story = {
  args: {
    table: {
      shape: 'strip',
      near: playSeat(AVERY, { deciding: true }),
      others: [
        playSeat(JORDAN, {
          state: { kind: 'reconnecting', label: 'Away' },
        }),
      ],
    },
    play: {
      ...FRAME_NO_PLAY,
      away: {
        person: PEOPLE.jordan,
        plainName: 'jordan_plays',
        twoSided: true,
      },
      canClaimWin: true,
      canResign: true,
    },
  },
};

/** A stand-in bot plays the viewer's side while they were away; they take it back. */
export const StandIn: Story = {
  args: {
    status: status({
      description: 'Red circle to move, played by a stand-in bot.',
    }),
    table: {
      shape: 'strip',
      near: playSeat(AVERY, { standIn: true, reclaim: true, deciding: true }),
      others: [playSeat(JORDAN)],
    },
  },
};

/** Offline with a game that needs the room: changes wait for the connection. */
export const ConnectionNeeded: Story = {
  args: {
    ...HELD,
    connection: 'needed',
    status: status({
      description: 'Your move, once you are back online.',
      plainTurn: false,
      emphasis: 'neutral',
    }),
  },
};

/** Offline with a solo game: it carries on on this device. */
export const OfflineLocal: Story = { args: { connection: 'offline-local' } };

/** A move made offline is held and played when the connection returns. */
export const MoveWaiting: Story = {
  args: {
    ...HELD,
    connection: 'waiting',
    status: status({ sending: true, emphasis: 'neutral' }),
  },
};

/**
 * A choice was refused: the reason sits on the board, with no alert card,
 * and the board stays where it was.
 */
export const ChoiceRefused: Story = {
  args: { error: 'That move is not legal in this position.' },
};

/** The same game once the choice is retried and the refusal clears: the board has not moved. */
export const ChoiceRetried: Story = {};

/** The game's own engine stopped: the saved score is kept and reopening recovers. */
export const Stopped: Story = {
  args: { stopped: true, onReopen: fn() },
  play: async ({ args, canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(await page.findByTestId('game-session-reopen'));
    await expect(args.onReopen).toHaveBeenCalled();
  },
};

const LONG_GAME_MOVES = [
  3, 0, 0, 1, 4, 3, 2, 3, 3, 2, 4, 4, 1, 3, 3, 6, 4, 2, 6, 0, 2, 5, 1, 2, 0, 4,
  5, 2, 6, 1, 5, 5, 4, 6, 6, 6,
];

/** A long game lists only its latest moves; earlier ones are reached from the moves. */
export const LongRecord: Story = {
  args: {
    record: record(LONG_GAME_MOVES.map((column) => String(column + 1))),
  },
  render: (args) => onBoard(LONG_GAME_MOVES)(args),
};

/** Long names and a long refusal keep the seats and notices readable. */
export const LongContent: Story = {
  args: {
    error:
      'Every side makes its secret choice before play goes on. Wait for the other players, then try again.',
    table: {
      shape: 'strip',
      near: playSeat(
        seat(
          'white',
          person('avery'),
          'avery_the_extraordinarily_patient_strategist'
        ),
        { deciding: true }
      ),
      others: [
        playSeat(
          seat(
            'black',
            person('jordan'),
            'jordan_plays_every_single_evening_online'
          )
        ),
      ],
    },
  },
};

export const ReviewMoves = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByTestId('game-session-review-moves')
    );
    await expect(
      await canvas.findByTestId('game-session-back-to-live')
    ).toBeVisible();
  },
} satisfies Story;

export const EarlierMove: Story = {
  args: { record: { ...record(MID_GAME_RECORD), displayedPly: 3 } },
  render: (args) => onReview(MID_GAME_MOVES)(args),
  play: ReviewMoves.play,
};

export const EarlierGame: Story = {
  args: {
    record: {
      ...record(MID_GAME_RECORD),
      earlier: ['game-2', 'game-1'],
      selection: 'game-1',
      displayedPly: 3,
    },
  },
  render: (args) => onReview(MID_GAME_MOVES)(args),
  play: ReviewMoves.play,
};

/** Pressing a move in the list opens the moves at that move; the live board is never rewound. */
export const OpenMove: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByTestId('game-session-review-move-3')
    );
    await expect(args.onSeek).toHaveBeenCalledWith(3);
    await expect(
      await canvas.findByTestId('game-session-back-to-live')
    ).toBeVisible();
  },
};

/** Resigning from the play bar asks first, over the board: nothing is chosen yet. */
export const ResignAsked: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByTestId('game-session-resign'));
    await canvas.findByText(/^You lose this game\./);
    await expect(
      await canvas.findByTestId('game-session-resign-confirm')
    ).toBeVisible();
    await expect(args.onChoose).not.toHaveBeenCalled();
  },
};

/**
 * The viewer offered a draw: the status line says it waits for an answer,
 * and play goes on meanwhile.
 */
export const DrawOfferSent: Story = {
  args: {
    play: {
      ...FRAME_NO_PLAY,
      drawOffered: true,
      drawOfferer: { person: PEOPLE.avery, plainName: 'avery' },
      canResign: true,
    },
  },
};

/** The opponent just left: the line says the win may be claimed after a minute. */
export const OpponentJustLeft: Story = {
  args: {
    table: {
      shape: 'strip',
      near: playSeat(AVERY, { deciding: true }),
      others: [
        playSeat(JORDAN, {
          state: { kind: 'reconnecting', label: 'Away' },
        }),
      ],
    },
    play: {
      ...FRAME_NO_PLAY,
      away: {
        person: PEOPLE.jordan,
        plainName: 'jordan_plays',
        twoSided: true,
      },
      canOfferDraw: true,
      canResign: true,
    },
  },
};

/**
 * At a bigger table the player whose turn it is left: nobody may claim the
 * win, and their turn waits until they return.
 */
export const AwayAtBiggerTable: Story = {
  args: {
    sides: ['white', 'black', 'red', 'blue'],
    status: status({
      lineup:
        'Red circle: avery. Yellow diamond: jordan_plays. Third seat: morgan. Fourth seat: robin.',
      description: 'Third seat to move.',
      emphasis: 'thinking',
    }),
    table: {
      shape: 'rail',
      near: playSeat(AVERY),
      others: [
        playSeat(JORDAN),
        playSeat(seat('red', person('morgan'), 'morgan'), {
          deciding: true,
          state: { kind: 'reconnecting', label: 'Away' },
        }),
        playSeat(seat('blue', person('robin'), 'robin')),
      ],
    },
    play: {
      ...FRAME_NO_PLAY,
      away: { person: PEOPLE.morgan, plainName: 'morgan', twoSided: false },
      canResign: true,
    },
  },
};

/** A move just made online is on its way: the line says so and the board waits. */
export const SendingMove: Story = {
  args: {
    record: record(YOUR_TURN_RECORD),
    status: status({ sending: true, emphasis: 'neutral' }),
  },
  render: (args) => onBoard(YOUR_TURN_MOVES)(args),
};

const BOT_GAME: Partial<GameSessionScreenViewProps> = {
  coach: companion(true),
  status: status({ lineup: BOT_LINEUP }),
  table: {
    shape: 'strip',
    near: playSeat(AVERY, { deciding: true }),
    others: [playSeat(BOT)],
  },
  play: { ...FRAME_NO_PLAY, canResign: true, canCancel: true },
  record: record(YOUR_TURN_RECORD),
};

export const BotGameYourTurn: Story = {
  args: BOT_GAME,
  render: (args) => onBoard(YOUR_TURN_MOVES, PlayBotsScreenView)(args),
};

/** The bot is thinking: the line says the bot is to move and the board waits. */
export const BotThinking: Story = {
  args: {
    ...BOT_GAME,
    coach: companion(false),
    record: record(MID_GAME_RECORD.slice(0, 7)),
    status: status({
      lineup: BOT_LINEUP,
      description: 'Yellow diamond to move.',
      emphasis: 'thinking',
    }),
    table: {
      shape: 'strip',
      near: playSeat(AVERY),
      others: [playSeat(BOT, { deciding: true })],
    },
  },
  render: (args) => onBoard(OPPONENT_TURN_MOVES, PlayBotsScreenView)(args),
};

/** Offline against a bot: the game carries on on this device, and says so. */
export const BotGameOffline: Story = {
  args: { ...BOT_GAME, connection: 'offline-local' },
  render: (args) => onBoard(YOUR_TURN_MOVES, PlayBotsScreenView)(args),
};

/** The bot game's engine stopped: Reopen game is the one command. */
export const BotGameStopped: Story = {
  args: { ...BOT_GAME, stopped: true, onReopen: fn() },
  render: (args) => onBoard(YOUR_TURN_MOVES, PlayBotsScreenView)(args),
  play: async ({ args, canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(await page.findByTestId('play-bots-reopen'));
    await expect(args.onReopen).toHaveBeenCalled();
  },
};
