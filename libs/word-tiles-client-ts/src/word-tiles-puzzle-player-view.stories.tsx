import { DEFAULT_LEXICON_KEY } from '@libs/word-tiles-shared-ts/word-tiles-lexicon';
import { evaluatePlacement } from '@libs/word-tiles-shared-ts/word-tiles-placement';
import {
  encodePuzzle,
  placementOf,
  rackTileIds,
  type WordTilesPuzzle,
  wordTilesPuzzleContent,
} from '@libs/word-tiles-shared-ts/word-tiles-puzzle';
import { INITIAL_RELAY } from '@libs/word-tiles-shared-ts/word-tiles-relay';
import { RULESET } from '@libs/word-tiles-shared-ts/word-tiles-ruleset';
import { wordTilesSeedPacks } from '@libs/word-tiles-shared-ts/word-tiles-seed-packs';
import { createSignal } from 'solid-js';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import type { LexiconState } from './use-word-tiles-lexicon';
import { useWordTilesLexicon } from './use-word-tiles-lexicon';
import { expectBlankTargets } from './word-tiles-blank-geometry.example';
import {
  CAT_AND_TOE,
  STORY_LEXICON,
  STORY_LEXICON_KEY,
} from './word-tiles-board-view.example';
import { assertClear } from './word-tiles-geometry.example';
import { expectBoardMap } from './word-tiles-map.example';
import {
  expectPrecisionDefault,
  viewPrecisionRegion,
} from './word-tiles-precision.example';
import { expectPuzzlePlacementContext } from './word-tiles-puzzle-geometry.example';
import { WordTilesPuzzlePlayerView } from './word-tiles-puzzle-player-view';
import { enlargeBoard } from './word-tiles-view.example';

const PUZZLE: WordTilesPuzzle = {
  ruleset: RULESET.id,
  lexicon: STORY_LEXICON_KEY,
  board: CAT_AND_TOE,
  rack: 'AEST?RN',
  target: 20,
};

const meta = {
  id: 'screens-games-word-tiles-puzzle',
  title: 'Screens/Space/Boards/Word Tiles/Puzzle',
  component: WordTilesPuzzlePlayerView,
  tags: ['autodocs'],
  parameters: {
    appRouter: true,
    controls: { exclude: ['onAction', 'lexicon'] },
  },
  args: {
    definition: encodePuzzle(PUZZLE),
    state: JSON.stringify({ v: 1, played: null, score: null }),
    disabled: false,
    lexicon: STORY_LEXICON,
    onAction: fn(),
    onReturnToLibrary: fn(),
    onRetryLexicon: fn(),
  },
} satisfies Meta<typeof WordTilesPuzzlePlayerView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A fresh attempt: the target, the frozen board and the rack. */
export const Ready: Story = {
  play: async ({ canvasElement }) =>
    expectPrecisionDefault(canvasElement, 'word-tiles-puzzle'),
};

/** The last move fell short: its score against the target. */
export const AfterAMove: Story = {
  args: {
    state: JSON.stringify({ v: 1, played: 'play:j9=0', score: 12 }),
  },
};

/**
 * The played move reached the target: the puzzle is solved, the word stays
 * on the board, and the way back to the puzzle library is offered.
 */
export const Solved: Story = {
  args: {
    definition: encodePuzzle({ ...PUZZLE, target: 6 }),
    state: JSON.stringify({ v: 1, played: 'play:j8=2', score: 8 }),
  },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByTestId('word-tiles-puzzle-complete')
    ).toHaveTextContent('Puzzle solved');
  },
};

/** The attempt is over: the board shows, but no tile can be placed. */
export const Disabled: Story = { args: { disabled: true } };

/** The word list did not load: retry makes placement available again. */
export const WordListUnavailable: Story = {
  render: (args) => {
    const [lexicon, setLexicon] = createSignal(args.lexicon);
    return (
      <WordTilesPuzzlePlayerView
        {...args}
        lexicon={lexicon()}
        onRetryLexicon={() => setLexicon(STORY_LEXICON)}
      />
    );
  },
  args: {
    lexicon: {
      status: 'unavailable',
      reason: 'Word list enable1.90ef7a729517 is unavailable',
    },
  },
};

/** Retry resolves the unavailable word list without replacing the player. */
export const RetryWordList: Story = {
  ...WordListUnavailable,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await page.findByRole('button', { name: 'Retry word list' })
    );
    await expect(
      page.queryByRole('button', { name: 'Retry word list' })
    ).not.toBeInTheDocument();
    await expect(
      canvas.getByTestId('word-tiles-puzzle-status')
    ).toHaveTextContent('Choose a tile');
    await expect(canvas.getByTestId('word-tiles-puzzle-rack-0')).toBeEnabled();
  },
};

/** A definition this app cannot read offers the real library destination. */
export const Unreadable: Story = {
  args: { definition: '{}' },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'This puzzle cannot be opened.'
    );
    const recovery = canvas.getByRole('button', { name: 'Puzzle library' });
    await expect(recovery).toBeVisible();
    await userEvent.click(recovery);
    await expect(args.onReturnToLibrary).toHaveBeenCalledOnce();
  },
};

/** E and A placed under TOE spell a word the list lacks: the preview says so. */
export const PlaceAWord: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await viewPrecisionRegion(canvasElement, 'View f11 to j15');
    for (const [tile, cell] of [
      ['17', 'i11'],
      ['0', 'i12'],
    ] as const) {
      await userEvent.click(
        await canvas.findByTestId(`word-tiles-puzzle-rack-${tile}`)
      );
      await userEvent.click(
        await canvas.findByTestId(`word-tiles-puzzle-cell-${cell}`)
      );
    }
    await expect(
      await canvas.findByTestId('word-tiles-puzzle-status')
    ).toHaveTextContent('Not in the word list');
    await expect(canvas.getByRole('alert')).toHaveTextContent('Recall tiles');
    await expect(canvas.getByTestId('word-tiles-puzzle-rack-17')).toBeEnabled();
  },
};

/**
 * S placed after CAT spells CATS, a listed word worth eight: the preview
 * says how many more points the twenty-point target needs.
 */
export const ShortOfTarget: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await viewPrecisionRegion(canvasElement, 'View f6 to j10');
    await userEvent.click(
      canvas.getByTestId(
        `word-tiles-puzzle-rack-${rackTileIds(PUZZLE.rack)[2]}`
      )
    );
    await userEvent.click(canvas.getByTestId('word-tiles-puzzle-cell-j8'));
    await expect(
      await canvas.findByTestId('word-tiles-puzzle-shortfall')
    ).toHaveTextContent('You need 12 more points to reach 20.');
  },
};

/** A real placement is scored by the domain evaluator and fed back into the player. */
export const ReachTarget: Story = {
  args: { definition: encodePuzzle({ ...PUZZLE, target: 6 }) },
  render: (args) => {
    const [state, setState] = createSignal(args.state);
    const [lexicon, setLexicon] = createSignal<LexiconState>({
      status: 'unavailable',
      reason: 'offline',
    });
    return (
      <WordTilesPuzzlePlayerView
        {...args}
        state={state()}
        lexicon={lexicon()}
        onRetryLexicon={() => setLexicon(STORY_LEXICON)}
        onAction={(action) => {
          const placed = placementOf(PUZZLE, action);
          if (placed === null) throw new Error('Invalid puzzle action');
          const result = evaluatePlacement(PUZZLE.board, placed);
          if (!result.ok) throw new Error('Invalid puzzle placement');
          setState(
            JSON.stringify({ v: 1, played: action, score: result.score.total })
          );
        }}
      />
    );
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await viewPrecisionRegion(canvasElement, 'View a1 to e5');
    await assertClear(canvas.getByTestId('word-tiles-puzzle-cell-a1'));
    await userEvent.click(canvas.getByTestId('word-tiles-puzzle-rack-0'));
    await userEvent.click(canvas.getByTestId('word-tiles-puzzle-cell-a1'));
    await expect(canvas.getByTestId('word-tiles-puzzle-submit')).toBeDisabled();
    await userEvent.click(canvas.getByTestId('word-tiles-puzzle-rack-0'));
    await viewPrecisionRegion(canvasElement, 'View f6 to j10');
    await assertClear(canvas.getByTestId('word-tiles-puzzle-cell-j8'));
    await userEvent.click(
      canvas.getByTestId(
        `word-tiles-puzzle-rack-${rackTileIds(PUZZLE.rack)[2]}`
      )
    );
    await userEvent.click(canvas.getByTestId('word-tiles-puzzle-cell-j8'));
    await expect(canvas.getByTestId('word-tiles-puzzle-submit')).toBeDisabled();
    await userEvent.click(
      within(canvasElement.ownerDocument.body).getByRole('button', {
        name: 'Retry word list',
      })
    );
    await expect(
      canvas.getByTestId('word-tiles-puzzle-cell-j8')
    ).toHaveTextContent('S');
    await expect(canvas.getByTestId('word-tiles-puzzle-submit')).toBeEnabled();
    await userEvent.click(canvas.getByTestId('word-tiles-puzzle-submit'));
    await expect(
      canvas.getByTestId('word-tiles-puzzle-score')
    ).toHaveTextContent('8 of 6');
    await expect(
      canvas.getByTestId('word-tiles-puzzle-complete')
    ).toHaveTextContent('Puzzle solved');
    await expect(
      canvas.queryByTestId('word-tiles-puzzle-submit')
    ).not.toBeInTheDocument();
    await expect(
      canvas.getByTestId('word-tiles-puzzle-cell-j8')
    ).toHaveAccessibleName(/committed/);
    const next = canvas.getByRole('button', { name: 'Puzzle library' });
    await expect(next).toBeVisible();
    const left = canvas
      .getByTestId('word-tiles-puzzle-target')
      .getBoundingClientRect().left;
    await expect(next.getBoundingClientRect().left).toBe(left);
    const board = canvas.getByTestId('word-tiles-puzzle');
    if (board.getAttribute('data-enlarged') === 'false') {
      await expect(board.getBoundingClientRect().left).toBe(left);
      const points = canvas.getByTestId(
        'word-tiles-puzzle-cell-j8'
      ).lastElementChild;
      if (!points) throw new Error('Missing tile value');
      await expect(getComputedStyle(points).display).not.toBe('none');
    }
    await userEvent.click(next);
    await expect(args.onReturnToLibrary).toHaveBeenCalledOnce();
    next.blur();
  },
};

/** Assign a blank through the enlarged board and retain its chosen letter. */
export const EnlargedBlank: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expectPuzzlePlacementContext(canvasElement);
    await enlargeBoard(canvasElement);
    await expectPuzzlePlacementContext(canvasElement);
    await userEvent.click(
      canvas.getByTestId(
        `word-tiles-puzzle-rack-${rackTileIds(PUZZLE.rack)[4]}`
      )
    );
    await assertClear(canvas.getByTestId('word-tiles-puzzle-cell-j8'));
    await userEvent.click(canvas.getByTestId('word-tiles-puzzle-cell-j8'));
    await expectBlankTargets(canvasElement, 'word-tiles-puzzle');
    await expect(canvas.getByTestId('word-tiles-puzzle-blank-A')).toHaveFocus();
    await userEvent.keyboard('s');
    await expect(canvas.getByTestId('word-tiles-puzzle-cell-j8')).toHaveFocus();
    await expect(
      canvas.getByTestId('word-tiles-puzzle-cell-j8')
    ).toHaveAccessibleName(/blank as S/);
    await expect(canvas.getByTestId('word-tiles-puzzle-submit')).toBeEnabled();
    await expect(
      canvas.getByTestId('word-tiles-puzzle-shortfall')
    ).toHaveTextContent('15 more points');
    await expect(
      canvas.getByTestId('word-tiles-puzzle-bonus')
    ).toHaveTextContent('j8: 3L triples this letter. Blank tiles score 0.');
    await expectPuzzlePlacementContext(canvasElement);
    await expectBoardMap(canvasElement, 'word-tiles-puzzle');
  },
};

export const ThreeRackRelay: Story = {
  render: (args) => {
    const [state, setState] = createSignal(INITIAL_RELAY);
    const lexicon = useWordTilesLexicon(() => DEFAULT_LEXICON_KEY);
    const definition = wordTilesSeedPacks[0]?.puzzles[0]?.definition ?? '';
    return (
      <WordTilesPuzzlePlayerView
        {...args}
        definition={definition}
        state={state()}
        lexicon={lexicon.state()}
        onRetryLexicon={lexicon.retry}
        onAction={(action) => {
          const next = wordTilesPuzzleContent.rules.apply(
            definition,
            state(),
            action
          );
          if (next.accepted) setState(next.state);
        }}
      />
    );
  },
};
