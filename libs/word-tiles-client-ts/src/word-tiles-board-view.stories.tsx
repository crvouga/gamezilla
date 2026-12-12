import {
  BOARD_CONTROLS_EXCLUDE,
  boardArgs,
  type GameTableStory,
  renderGameTable,
} from '@libs/game-session-client-ts/game-frame-table.example';
import {
  decodePosition,
  encodePosition,
  newPosition,
  type WordTilesPosition,
} from '@libs/word-tiles-shared-ts/word-tiles-position';
import { seatSides } from '@libs/word-tiles-shared-ts/word-tiles-ruleset';
import type { GameFrameBoardProps } from '@pkgs/turn-game-shared-ts/game-frame';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { expectBlankTargets } from './word-tiles-blank-geometry.example';
import {
  createWordTilesSession,
  WordTilesBoardView,
  type WordTilesBoardViewProps,
} from './word-tiles-board-view';
import {
  CAT_AND_TOE,
  STORY_LEXICON,
  STORY_LEXICON_KEY,
} from './word-tiles-board-view.example';
import { checkEnlargedCoordinates } from './word-tiles-coordinate.example';
import { findAndPlace } from './word-tiles-find-square.example';
import { wordTilesFrame } from './word-tiles-frame';
import { wordTilesGameClient } from './word-tiles-game-client';
import {
  checkCatStatusGeometry,
  checkExchangeGeometry,
  checkInitialWordWorkspace,
} from './word-tiles-geometry.example';
import { matchJourney } from './word-tiles-match-journey.example';
import { expectPrecisionDefault } from './word-tiles-precision.example';
import { enlargeBoard } from './word-tiles-view.example';

function table(changes: Partial<WordTilesPosition> = {}): string {
  return encodePosition({ ...newPosition(2, STORY_LEXICON_KEY), ...changes });
}

const RACK = '11,0,82,98,25,77,69';
const LATER_RACK = '59,17,70,80,36,53,99';
const MID_GAME = table({
  board: CAT_AND_TOE,
  scores: [10, 3],
  bag: 81,
});

function renderTable(
  args: WordTilesBoardViewProps & { readonly moves?: readonly string[] },
  context: {
    readonly parameters: Readonly<Record<string, unknown>> & {
      readonly table?: GameTableStory;
    };
  }
) {
  const seats = decodePosition(args.position)?.seats ?? 2;
  const presentation = {
    ...wordTilesGameClient.presentation,
    frame: {
      ...wordTilesFrame(seats),
      createBoard: (board: GameFrameBoardProps) =>
        createWordTilesSession(board, {
          lexicon: {
            state: () => args.lexicon,
            retry: () => args.onRetryLexicon(),
          },
          random: () => args.random(),
        }),
    },
  };
  return renderGameTable(presentation, seatSides(seats), args, {
    parameters: {
      ...context.parameters,
      table: {
        ...context.parameters.table,
        get turn() {
          return seatSides(seats)[decodePosition(args.position)?.turn ?? 0];
        },
        get moves() {
          return args.moves ?? context.parameters.table?.moves;
        },
      },
    },
  });
}

const meta = {
  id: 'screens-games-word-tiles-board',
  title: 'Screens/Space/Boards/Word Tiles/Board',
  component: WordTilesBoardView,
  tags: ['autodocs'],
  render: (args, context) => renderTable(args, context),
  parameters: {
    appRouter: true,
    controls: {
      exclude: [...BOARD_CONTROLS_EXCLUDE, 'lexicon', 'random'],
    },
    table: { turn: 'white' } satisfies GameTableStory,
  },
  args: {
    ...boardArgs(table(), { interactive: true, hand: RACK }),
    lexicon: STORY_LEXICON,
    onRetryLexicon: fn(),
    random: () => 0.5,
  },
} satisfies Meta<typeof WordTilesBoardView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A new game: the first word must cover the centre star. */
export const Opening: Story = {
  play: async ({ canvasElement }) => {
    await checkInitialWordWorkspace(canvasElement);
    await expectPrecisionDefault(canvasElement, 'game-session-board');
  },
};

/** A live authority fixture for native input, scoring and turn settlement. */
export const TwoPlayerMatch: Story = {
  render: (args, context) => renderTable(matchJourney(args), context),
};

/** Three players use the same production board and authority as two players. */
export const ThreePlayerMatch: Story = {
  args: { position: encodePosition(newPosition(3, STORY_LEXICON_KEY)) },
  render: (args, context) => renderTable(matchJourney(args), context),
};

/** Four players retain private racks while the accepted move updates every score. */
export const FourPlayerMatch: Story = {
  args: { position: encodePosition(newPosition(4, STORY_LEXICON_KEY)) },
  render: (args, context) => renderTable(matchJourney(args), context),
  play: async ({ canvasElement }) =>
    findAndPlace(canvasElement, 'game-session-board'),
};

/** Mid-game on the person's turn: words on the board, a fresh rack. */
export const YourTurn: Story = {
  args: { position: MID_GAME, hand: LATER_RACK, lastAction: 'play:i9O.i10E' },
  play: async ({ canvasElement }) => {
    const board = within(canvasElement);
    await expect(
      board.getByTestId('game-session-board-cell-i9')
    ).toHaveAccessibleName(/last move/);
    await expect(
      board.getByTestId('game-session-board-cell-i8')
    ).toHaveAccessibleName(/committed$/);
    await checkInitialWordWorkspace(canvasElement);
    await expectPrecisionDefault(canvasElement, 'game-session-board');
  },
};

/** Teal is playing: the rack shows, but nothing can be sent. */
export const WaitingForOpponent: Story = {
  args: {
    position: table({ board: CAT_AND_TOE, scores: [10, 3], turn: 1 }),
    hand: LATER_RACK,
    interactive: false,
  },
  parameters: { table: { turn: 'black' } satisfies GameTableStory },
};

/** A watcher sees the board and is told racks stay private. */
export const Watching: Story = {
  args: { position: MID_GAME, hand: null, interactive: false },
  parameters: { table: { viewer: null, turn: 'white' } },
};

/** The word list would not load here: the board offers loading it again. */
export const WordListUnavailable: Story = {
  args: {
    lexicon: {
      status: 'unavailable',
      reason: 'Word list enable1.90ef7a729517 is unavailable',
    },
  },
};

/** Three seats: the third player's turn with all scores and rack counts visible. */
export const ThreePlayers: Story = {
  args: {
    position: encodePosition({
      ...newPosition(3, STORY_LEXICON_KEY),
      board: CAT_AND_TOE,
      scores: [10, 3, 0],
      bag: 74,
      turn: 2,
    }),
    hand: null,
    interactive: false,
  },
  parameters: { table: { viewer: null, turn: 'red' } },
};

/** Four seats: every rack's count beside its seat, one board between them. */
export const FourPlayers: Story = {
  args: {
    position: encodePosition({
      ...newPosition(4, STORY_LEXICON_KEY),
      board: CAT_AND_TOE,
      scores: [10, 3, 0, 0],
      bag: 67,
      turn: 2,
    }),
    hand: null,
    interactive: false,
  },
  parameters: { table: { viewer: null, turn: 'red' } },
};

/** Amber used the last tile with the bag empty: the game is over. */
export const GameOver: Story = {
  args: {
    position: table({
      board: CAT_AND_TOE,
      scores: [187, 154],
      racks: [0, 2],
      bag: 0,
      ended: 'out',
    }),
    lastAction: 'play:i9O.i10E;end:0,8',
    hand: '',
    interactive: false,
  },
  parameters: {
    table: {
      ending: { winner: 'white', reason: 'rack emptied' },
    } satisfies GameTableStory,
  },
};

/** A position this app cannot read says so. */
export const Unreadable: Story = {
  args: { position: 'wt2|not-a-position', hand: null },
  play: async ({ canvasElement }) => {
    const reload = within(canvasElement).getByRole('link', {
      name: 'Check app version',
    });
    await expect(reload).toHaveAttribute('href', '/more/about');
    await expect(reload).toBeVisible();
  },
};

/** C, A and T placed across the star: the preview scores the word it checked. */
export const PlaceAWord: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const [tile, cell] of [
      ['11', 'g8'],
      ['0', 'h8'],
      ['82', 'i8'],
    ] as const) {
      await userEvent.click(
        await canvas.findByTestId(`game-session-board-rack-${tile}`)
      );
      await userEvent.click(
        await canvas.findByTestId(`game-session-board-cell-${cell}`)
      );
    }
    await expect(
      await canvas.findByTestId('game-session-board-status')
    ).toHaveTextContent('CAT 5 × 2 = 10 points');
  },
};

async function placeTiles(
  canvasElement: HTMLElement,
  placements: readonly (readonly [string, string])[]
): Promise<void> {
  const canvas = within(canvasElement);
  for (const [tile, cell] of placements) {
    await userEvent.click(
      await canvas.findByTestId(`game-session-board-rack-${tile}`)
    );
    await userEvent.click(
      await canvas.findByTestId(`game-session-board-cell-${cell}`)
    );
  }
}

/**
 * A, C and T placed across the star spell ACT, which the word list lacks:
 * the preview names the word and Play word stays off.
 */
export const NotInWordList: Story = {
  play: async ({ canvasElement }) => {
    await placeTiles(canvasElement, [
      ['0', 'g8'],
      ['11', 'h8'],
      ['82', 'i8'],
    ]);
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByTestId('game-session-board-status')
    ).toHaveTextContent('Not in the word list: ACT');
    await expect(
      canvas.getByTestId('game-session-board-submit')
    ).toBeDisabled();
  },
};

/** C on the star and A one square down and right: refused, with the rule. */
export const TilesNotInOneLine: Story = {
  play: async ({ canvasElement }) => {
    await placeTiles(canvasElement, [
      ['11', 'h8'],
      ['0', 'i9'],
    ]);
    await expect(
      await within(canvasElement).findByTestId('game-session-board-status')
    ).toHaveTextContent('Place every tile in one row or one column.');
  },
};

/**
 * The blank placed on the star: the letter picker is open, and nothing can
 * be played until a letter is chosen.
 */
export const BlankLetterPicker: Story = {
  play: async ({ canvasElement }) => {
    await placeTiles(canvasElement, [['98', 'h8']]);
    await expect(
      await within(canvasElement).findByTestId('game-session-board-blank-E')
    ).toBeVisible();
  },
};

/**
 * Exchange chosen from More actions, with the Q and S picked: the rack
 * marks them and the line says two tiles go back, scoring nothing.
 */
export const ChoosingTilesToExchange: Story = {
  args: { position: MID_GAME },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByTestId('game-session-board-more'));
    await userEvent.click(canvas.getByTestId('game-session-board-exchange'));
    await userEvent.click(canvas.getByTestId('game-session-board-rack-69'));
    await userEvent.click(canvas.getByTestId('game-session-board-rack-77'));
    await expect(
      canvas.getByTestId('game-session-board-exchange-confirm')
    ).toBeEnabled();
  },
};

/**
 * The bag is empty late in the game, after two scoreless turns: four tiles
 * left in the rack, and exchanging is no longer possible.
 */
export const BagEmpty: Story = {
  args: {
    position: table({
      board: CAT_AND_TOE,
      scores: [176, 168],
      racks: [4, 3],
      bag: 0,
      scoreless: 2,
    }),
    hand: '17,70,36,53',
  },
};

/** While the word list loads, a placed word is scored but not yet checked. */
export const CheckingWords: Story = {
  args: { lexicon: { status: 'loading' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const [tile, cell] of [
      ['11', 'g8'],
      ['0', 'h8'],
      ['82', 'i8'],
    ] as const) {
      await userEvent.click(
        await canvas.findByTestId(`game-session-board-rack-${tile}`)
      );
      await userEvent.click(
        await canvas.findByTestId(`game-session-board-cell-${cell}`)
      );
    }
    await expect(
      await canvas.findByTestId('game-session-board-status')
    ).toHaveTextContent('CAT 5 × 2 = 10 points · checking words…');
  },
};

/** More actions open under the row: undo and redo, passing and exchanging. */
export const MoreActions: Story = {
  args: { position: MID_GAME },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId('game-session-board-more'));
    for (const action of ['undo', 'redo', 'pass', 'exchange'])
      await expect(
        canvas.getByTestId(`game-session-board-${action}`)
      ).toBeVisible();
  },
};

/** Draft recovery asserts real tile movement, not an action callback. */
export const RecallAndRestore: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const cell = await canvas.findByTestId('game-session-board-cell-h8');
    await userEvent.click(
      await canvas.findByTestId('game-session-board-rack-11')
    );
    await userEvent.click(cell);
    await expect(cell).toHaveAttribute('data-state', 'tentative');
    await expect(cell).toHaveAccessibleName('C 3, h8, your tentative tile');
    await userEvent.click(canvas.getByTestId('game-session-board-rack-11'));
    await expect(cell).toHaveAttribute('data-state', 'empty');
    await userEvent.click(canvas.getByTestId('game-session-board-more'));
    await userEvent.click(await canvas.findByTestId('game-session-board-undo'));
    await expect(cell).toHaveAttribute('data-state', 'tentative');
    await userEvent.click(canvas.getByTestId('game-session-board-more'));
    await userEvent.click(await canvas.findByTestId('game-session-board-redo'));
    await expect(cell).toHaveAttribute('data-state', 'empty');
  },
};

/** Assigning a blank changes the tile on the board while retaining zero points. */
export const AssignABlank: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await checkInitialWordWorkspace(canvasElement);
    await userEvent.click(
      await canvas.findByTestId('game-session-board-rack-98')
    );
    const cell = await canvas.findByTestId('game-session-board-cell-h8');
    await userEvent.click(cell);
    await expectBlankTargets(canvasElement, 'game-session-board');
    await userEvent.click(
      await canvas.findByTestId('game-session-board-blank-E')
    );
    await expect(cell).toHaveAccessibleName(
      'E 0, h8, your tentative blank as E'
    );
    const letter = within(cell).getByText('E', { exact: true });
    await expect(letter).toHaveStyle({ textDecorationLine: 'underline' });
    await expect(cell).toHaveAttribute('data-state', 'tentative');
  },
};

/** Real authority accepts the retained CAT draft after the word list recovers. */
export const RecoverAndSubmit: Story = {
  args: { lexicon: { status: 'unavailable', reason: 'offline' } },
  render: (args, context) => renderTable(matchJourney(args), context),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    await expect(
      await page.findByTestId('game-session-board-lexicon-retry')
    ).toBeVisible();
    await enlargeBoard(canvasElement);
    for (const [tile, cell] of [
      ['11', 'g8'],
      ['0', 'h8'],
      ['82', 'i8'],
    ]) {
      await userEvent.click(
        canvas.getByTestId(`game-session-board-rack-${tile}`)
      );
      await userEvent.click(
        canvas.getByTestId(`game-session-board-cell-${cell}`)
      );
    }
    await expect(
      page.getByText(
        /Reload it to preview words, or play for the game to check them/
      )
    ).toBeVisible();
    await expect(canvas.getByTestId('game-session-board-submit')).toBeEnabled();
    await expect(canvas.getByText(/checked when you play/)).toBeVisible();
    await checkCatStatusGeometry(canvasElement);
    await userEvent.click(page.getByTestId('game-session-board-lexicon-retry'));
    await expect(
      canvas.getByTestId('game-session-board-cell-h8')
    ).toHaveAttribute('data-state', 'tentative');
    await userEvent.click(canvas.getByTestId('game-session-board-submit'));
    await expect(
      canvas.getByTestId('game-session-board-cell-h8')
    ).toHaveAttribute('data-state', 'recent');
    await expect(
      canvas.queryByTestId('game-session-board-rack-11')
    ).not.toBeInTheDocument();
    await expect(
      canvas.getByTestId('game-session-board-submit')
    ).toBeDisabled();
    await expect(
      within(canvas.getByTestId('game-session-white')).getByText('10', {
        exact: true,
      })
    ).toBeVisible();
    await waitFor(() =>
      expect(canvas.getByTestId('game-session-status')).toHaveTextContent(
        'jordan_plays to play'
      )
    );
    await expect(canvas.getByTestId('game-session-black')).toHaveAttribute(
      'aria-current',
      'step'
    );
    await expect(
      canvas.getByText('Plan your next word while you wait.')
    ).toBeVisible();
  },
};

export const AcceptedPass: Story = {
  render: (args, context) => renderTable(matchJourney(args), context),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByTestId('game-session-board-more'));
    await userEvent.click(canvas.getByTestId('game-session-board-pass'));
    await userEvent.click(canvas.getByTestId('game-session-board-more'));
    await expect(canvas.getByTestId('game-session-board-pass')).toBeDisabled();
    await userEvent.click(canvas.getByTestId('game-session-board-more'));
    await expect(
      canvas.getByTestId('game-session-board-cell-h8')
    ).toHaveAttribute('data-state', 'empty');
    await expect(
      canvas.getByTestId('game-session-board-rack-11')
    ).toBeInTheDocument();
  },
};

export const AcceptedExchange: Story = {
  render: (args, context) => renderTable(matchJourney(args), context),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByTestId('game-session-board-more'));
    await userEvent.click(canvas.getByTestId('game-session-board-exchange'));
    await userEvent.click(canvas.getByTestId('game-session-board-rack-11'));
    await expect(
      canvas.queryByTestId('game-session-board-submit')
    ).not.toBeInTheDocument();
    await checkExchangeGeometry(canvasElement);
    await userEvent.click(
      canvas.getByTestId('game-session-board-exchange-confirm')
    );
    await expect(
      canvas.queryByTestId('game-session-board-rack-11')
    ).not.toBeInTheDocument();
    await userEvent.click(canvas.getByTestId('game-session-board-more'));
    await expect(canvas.getByTestId('game-session-board-pass')).toBeDisabled();
    await userEvent.click(canvas.getByTestId('game-session-board-more'));
    await expect(
      canvas.queryByTestId('game-session-board-exchange-confirm')
    ).not.toBeInTheDocument();
    await expect(
      canvas.queryByTestId('game-session-board-exchange-cancel')
    ).not.toBeInTheDocument();
    await expect(
      canvas.getByTestId('game-session-board-submit')
    ).toBeDisabled();
  },
};

/** Sticky coordinates and the focused target remain clear at centre and all edges. */
export const EnlargedCoordinates: Story = {
  play: async ({ canvasElement }) => checkEnlargedCoordinates(canvasElement),
};
