import {
  boardArgs,
  type GameTableStory,
} from '@libs/game-session-client-ts/game-frame-table.example';
import {
  encodePosition,
  newPosition,
} from '@libs/word-tiles-shared-ts/word-tiles-position';
import { asKeyword } from '@pkgs/keyword-shared-ts/keyword';
import { KvProvider } from '@pkgs/kv-root-client-ts/solid';
import { KvImplInMemory } from '@pkgs/kv-root-shared-ts/impl-in-memory';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import {
  WordTilesBoardView,
  type WordTilesBoardViewProps,
} from './word-tiles-board-view';
import {
  CAT_AND_TOE,
  CAT_AND_TOE_MOVES,
  STORY_LEXICON,
  STORY_LEXICON_KEY,
} from './word-tiles-board-view.example';
import { renderWordTilesTable } from './word-tiles-table.example';

const VALUE = asKeyword('ui.prefs/value');
const MID_GAME = encodePosition({
  ...newPosition(2, STORY_LEXICON_KEY),
  board: CAT_AND_TOE,
  scores: [10, 4],
  bag: 81,
});

function withPreferences(
  saved: Readonly<Record<string, boolean | string>>,
  args: WordTilesBoardViewProps,
  context: Parameters<typeof renderWordTilesTable>[1]
) {
  const kv = new KvImplInMemory();
  for (const [name, value] of Object.entries(saved))
    void kv.put(asKeyword(`ui.prefs/game-word-tiles-${name}`), {
      [VALUE]: value,
    });
  return (
    <KvProvider value={kv}>{renderWordTilesTable(args, context)}</KvProvider>
  );
}

const meta = {
  id: 'screens-games-word-tiles-preferences',
  title: 'Screens/Space/Boards/Word Tiles/Preferences',
  component: WordTilesBoardView,
  tags: ['autodocs'],
  parameters: {
    appRouter: true,
    controls: { disable: true },
    table: { turn: 'white', moves: CAT_AND_TOE_MOVES } satisfies GameTableStory,
  },
  args: {
    ...boardArgs(MID_GAME, {
      interactive: true,
      hand: '11,0,82,98,25,77,69',
      lastAction: 'play:i9O.i10E',
    }),
    lexicon: STORY_LEXICON,
    onRetryLexicon: fn(),
    random: () => 0.5,
  },
} satisfies Meta<typeof WordTilesBoardView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A quiet board: no tile points, no bonus labels and no last-move mark. */
export const QuietBoard: Story = {
  render: (args, context) =>
    withPreferences(
      { 'tile-points': false, 'bonus-labels': false, 'last-move': false },
      args,
      context
    ),
  play: async ({ canvasElement }) => {
    const board = within(canvasElement);
    await waitFor(() =>
      expect(board.getByTestId('game-session-board-cell-i9')).toHaveAttribute(
        'data-state',
        'committed'
      )
    );
    await expect(
      board.getByTestId('game-session-board-cell-a1')
    ).toHaveTextContent('');
  },
};

/** Passing asks first, so a stray tap cannot cost the turn. */
export const AsksBeforePassing: Story = {
  render: (args, context) =>
    withPreferences({ 'confirm-moves': 'pass' }, args, context),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByTestId('game-session-board-more'));
    await userEvent.click(canvas.getByTestId('game-session-board-pass'));
    await expect(
      await within(document.body).findByText('Pass your turn?')
    ).toBeVisible();
  },
};

/**
 * Confirm set to every move: S added to CAT spells CATS, and Play word asks
 * first, showing what the word scores.
 */
export const AsksBeforePlaying: Story = {
  render: (args, context) =>
    withPreferences({ 'confirm-moves': 'all' }, args, context),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByTestId('game-session-board-rack-77')
    );
    await userEvent.click(
      await canvas.findByTestId('game-session-board-cell-j8')
    );
    await userEvent.click(canvas.getByTestId('game-session-board-submit'));
    await expect(
      await within(document.body).findByText('Play this word?')
    ).toBeVisible();
  },
};
