import { GamePreferencesDevice } from '@libs/game-menu-client-ts/game-preferences-device';
import { sokobanPuzzleContent } from '@libs/sokoban-shared-ts/sokoban-puzzle-content';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { SokobanHistory } from './sokoban-history.example';
import { SokobanPlayer } from './sokoban-player';
import {
  DENSE_MAXIMUM_BOARD,
  MAXIMUM_BOARD,
  playedTwoCrates,
  SOLVING_MOVES,
  TWO_CRATES,
} from './sokoban-player.example';
import { largeBoardView, moveButtons } from './sokoban-preferences';

const openLibrary = fn();

const meta = {
  id: 'screens-games-sokoban-puzzle',
  title: 'Screens/Space/Boards/Sokoban/Puzzle',
  component: SokobanPlayer,
  tags: ['autodocs'],
  render: (args) => <SokobanHistory {...args} onOpenLibrary={openLibrary} />,
  parameters: {
    appRouter: true,
    test: { restoreMocks: false },
    controls: { exclude: ['onAction'] },
  },
  args: {
    definition: TWO_CRATES,
    state: playedTwoCrates([]),
    disabled: false,
    onAction: fn(),
  },
} satisfies Meta<typeof SokobanPlayer>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The start: the worker beside two crates, two goals to fill. */
export const Fresh: Story = {};

const maximumStart = sokobanPuzzleContent.rules.initial(MAXIMUM_BOARD);
if (!maximumStart.accepted) throw new Error('Invalid maximum board fixture');

/** All 400 supported tiles, using the production board and movement rules. */
export const MaximumBoard: Story = {
  args: { definition: MAXIMUM_BOARD, state: maximumStart.state },
};

const denseStart = sokobanPuzzleContent.rules.initial(DENSE_MAXIMUM_BOARD);
if (!denseStart.accepted) throw new Error('Invalid dense board fixture');

/** The size limit, crowded with 36 crates and goals among pillars. */
export const DenseMaximumBoard: Story = {
  args: { definition: DENSE_MAXIMUM_BOARD, state: denseStart.state },
};

/** One crate pushed onto its goal; moves and pushes counted. */
export const InProgress: Story = {
  args: { state: playedTwoCrates(SOLVING_MOVES.slice(0, 2)) },
  play: async ({ canvasElement }) => {
    const restart = within(canvasElement).getByRole('button', {
      name: 'Restart',
    });
    await expect(restart).toHaveAttribute('data-intent', 'neutral');
    await expect(restart).toHaveAttribute('data-variant', 'outline');
  },
};

/** Every crate on a goal; only assistive technology is told, the screen celebrates. */
export const Solved: Story = {
  args: { state: playedTwoCrates(SOLVING_MOVES), disabled: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const board = canvas.getByTestId('sokoban-board').getBoundingClientRect();
    const announcement = canvas.getByTestId('sokoban-solved');
    await expect(announcement).toHaveTextContent('All crates are on goals');
    await expect(announcement.closest('[role="status"]')).toHaveClass(
      'sr-only'
    );
    await expect(board.height).toBeGreaterThan(0);
    await expect(
      canvas.queryByRole('button', { name: 'More puzzles' })
    ).toBeNull();
    await expect(canvas.getByTestId('puzzle-solved-title')).toBeVisible();
    await userEvent.click(canvas.getByTestId('game-result-close'));
    canvas.getByTestId('sokoban-board').focus();
    await userEvent.keyboard('{ArrowLeft}');
    await expect(canvas.getByTestId('sokoban-counts')).toHaveAttribute(
      'data-moves',
      '8'
    );
    await userEvent.click(canvas.getByTestId('content-open-progress'));
    await expect(
      canvas.getByTestId('content-attempt-complete')
    ).toHaveTextContent('Completion saved');
    await expect(
      canvas.getByRole('button', { name: 'Pack overview' })
    ).toBeVisible();
  },
};

/** The finished board once its result is put away: every crate checked green. */
export const SolvedBoard: Story = {
  args: { state: playedTwoCrates(SOLVING_MOVES) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByTestId('game-result-close'));
    await expect(
      canvasElement.querySelectorAll('[data-tone="settled"]')
    ).toHaveLength(2);
  },
};

/** A crate shoved past its goal against the wall: only Undo or Restart helps. */
export const Stuck: Story = {
  args: { state: playedTwoCrates(['right', 'right', 'right']) },
};

/** The same board on the light theme. */
export const LightTheme: Story = {
  globals: { theme: 'light' },
  args: { state: playedTwoCrates(SOLVING_MOVES.slice(0, 2)) },
};

/** While the shared player is not taking moves, the board stays still. */
export const Disabled: Story = { args: { disabled: true } };

/**
 * A pack puzzle this app cannot open has one way out: the pack card's
 * Pack overview (the board's own "More puzzles" defers to it).
 */
export const Unreadable: Story = {
  args: { definition: '{}' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.queryByRole('button', { name: 'More puzzles' })
    ).toBeNull();
    await expect(canvas.getByTestId('sokoban-unreadable')).toHaveTextContent(
      'This puzzle cannot be opened. Choose another from Pack overview.'
    );
    await userEvent.click(canvas.getByTestId('content-open-progress'));
    const button = within(
      canvas.getByTestId('puzzle-attempt-pack-actions')
    ).getByRole('button', { name: 'Pack overview' });
    const rect = button.getBoundingClientRect();
    await expect(rect.height).toBeGreaterThanOrEqual(32);
    await expect(rect.top).toBeGreaterThanOrEqual(0);
    await expect(rect.bottom).toBeLessThanOrEqual(window.innerHeight);
    openLibrary.mockClear();
    await userEvent.click(button);
    await expect(openLibrary).toHaveBeenCalledTimes(1);
  },
};

/** Walking into the wall is refused, with the reason, and sends nothing. */
export const BlockedMove: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    (await canvas.findByTestId('sokoban-board')).focus();
    await userEvent.keyboard('{ArrowLeft}');
    await expect(
      await canvas.findByTestId('sokoban-refusal')
    ).toHaveTextContent("The worker's way is blocked.");
    await expect(args.onAction).not.toHaveBeenCalled();
    await expect(canvas.getByTestId('sokoban-refusal')).not.toHaveTextContent(
      'undo'
    );
  },
};

/**
 * Pushing a crate into the other crate is refused, with the reason, and the
 * worker stays below it.
 */
export const CrateCannotMove: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    (await canvas.findByTestId('sokoban-board')).focus();
    await userEvent.keyboard('{ArrowDown}{ArrowRight}');
    await expect(canvas.getByTestId('sokoban-counts')).toHaveAttribute(
      'data-moves',
      '2'
    );
    await userEvent.keyboard('{ArrowUp}');
    await expect(
      await canvas.findByTestId('sokoban-refusal')
    ).toHaveTextContent('That crate cannot move.');
  },
};

/** With Move buttons off in Sokoban preferences, the board stands alone. */
export const WithoutMoveButtons: Story = {
  args: { state: playedTwoCrates(SOLVING_MOVES.slice(0, 2)) },
  decorators: [
    (Story) => (
      <GamePreferencesDevice saved={[[moveButtons, false]]}>
        <Story />
      </GamePreferencesDevice>
    ),
  ],
};

/**
 * Large boards set to open close up: the twenty-by-twenty board starts on
 * the squares around the worker, with Show whole board under it.
 */
export const LargeBoardCloseUp: Story = {
  args: { definition: MAXIMUM_BOARD, state: maximumStart.state },
  decorators: [
    (Story) => (
      <GamePreferencesDevice saved={[[largeBoardView, 'closer']]}>
        <Story />
      </GamePreferencesDevice>
    ),
  ],
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByRole('button', {
        name: /^Show whole board/,
      })
    ).toBeVisible();
  },
};

/** Real rule transitions from the first push to every crate on a goal. */
export const SolveWithKeyboard: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    (await canvas.findByTestId('sokoban-board')).focus();
    await userEvent.keyboard('{ArrowLeft}');
    await expect(await canvas.findByTestId('sokoban-refusal')).toBeVisible();
    for (const key of [
      'ArrowRight',
      'ArrowRight',
      'ArrowLeft',
      'ArrowLeft',
      'ArrowUp',
      'ArrowRight',
      'ArrowRight',
    ]) {
      await userEvent.keyboard(`{${key}}`);
    }
    await expect(await canvas.findByTestId('sokoban-counts')).toHaveAttribute(
      'data-moves',
      '7'
    );
    await expect(canvas.getByTestId('sokoban-counts')).toHaveAttribute(
      'data-pushes',
      '4'
    );
    await expect(canvas.getByTestId('sokoban-solved')).toHaveTextContent(
      'All crates are on goals'
    );
    await expect(
      canvas.queryByTestId('sokoban-refusal')
    ).not.toBeInTheDocument();
  },
};

/** Letter-key movement, a blocked push, and recovery use the same real rules. */
export const LetterKeyRecovery: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const board = canvas.getByTestId('sokoban-board');
    board.focus();
    await userEvent.keyboard('a');
    await expect(canvas.getByTestId('sokoban-refusal')).toBeVisible();
    await userEvent.keyboard('dd');
    await expect(canvas.getByTestId('sokoban-counts')).toHaveAttribute(
      'data-pushes',
      '2'
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Undo' }));
    await expect(canvas.getByTestId('sokoban-counts')).toHaveAttribute(
      'data-moves',
      '1'
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Redo' }));
    await expect(canvas.getByTestId('sokoban-counts')).toHaveAttribute(
      'data-moves',
      '2'
    );
    board.focus();
    await userEvent.keyboard('aawdd');
    await expect(canvas.getByTestId('sokoban-solved')).toBeVisible();
    await userEvent.click(canvas.getByTestId('game-result-close'));
    await userEvent.click(canvas.getByRole('button', { name: 'Restart' }));
    await expect(canvas.getByTestId('sokoban-counts')).toHaveAttribute(
      'data-moves',
      '0'
    );
    await expect(
      canvas.queryByTestId('sokoban-solved')
    ).not.toBeInTheDocument();
  },
};

const CORNER = JSON.stringify({
  format: 1,
  rows: ['######', '# $@.#', '#    #', '######'],
});
const cornerStart = sokobanPuzzleContent.rules.initial(CORNER);
if (!cornerStart.accepted) throw new Error('Invalid corner fixture');

/** Undo a crate pushed into a corner, restore it with redo, then recover and solve. */
export const CornerRecovery: Story = {
  args: { definition: CORNER, state: cornerStart.state },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const board = canvas.getByTestId('sokoban-board');
    board.focus();
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');
    await expect(canvas.getByTestId('sokoban-refusal')).toBeVisible();
    await expect(canvas.getByTestId('sokoban-counts')).toHaveAttribute(
      'data-moves',
      '1'
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Undo' }));
    await expect(canvas.getByTestId('sokoban-counts')).toHaveAttribute(
      'data-moves',
      '0'
    );
    await expect(
      canvas.queryByTestId('sokoban-refusal')
    ).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Redo' }));
    await expect(
      canvas.queryByTestId('sokoban-refusal')
    ).not.toBeInTheDocument();
    await expect(canvas.getByTestId('sokoban-counts')).toHaveAttribute(
      'data-pushes',
      '1'
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Undo' }));
    board.focus();
    await userEvent.keyboard(
      '{ArrowDown}{ArrowLeft}{ArrowLeft}{ArrowUp}{ArrowRight}{ArrowRight}'
    );
    await expect(canvas.getByTestId('sokoban-solved')).toBeVisible();
    await expect(canvas.getByTestId('sokoban-counts')).toHaveAttribute(
      'data-pushes',
      '2'
    );
    await userEvent.click(canvas.getByTestId('game-result-close'));
    await userEvent.click(canvas.getByRole('button', { name: 'Restart' }));
    await expect(canvas.getByTestId('sokoban-counts')).toHaveAttribute(
      'data-moves',
      '0'
    );
    await expect(
      canvas.queryByTestId('sokoban-solved')
    ).not.toBeInTheDocument();
    await userEvent.click(canvas.getByTestId('content-open-progress'));
    await expect(canvas.queryByText('Completion saved')).toBeNull();
    await expect(
      canvas.getByTestId('content-attempt-solved-before')
    ).toBeVisible();
  },
};
