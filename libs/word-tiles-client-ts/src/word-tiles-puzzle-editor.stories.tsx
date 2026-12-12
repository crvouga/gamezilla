import { StoryPuzzleBuilder } from '@libs/game-puzzle-client-ts/content-builder-story.example';
import {
  encodePuzzle,
  readPuzzle,
} from '@libs/word-tiles-shared-ts/word-tiles-puzzle';
import { createSignal } from 'solid-js';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { CAT_AND_TOE } from './word-tiles-board-view.example';
import { WordTilesPuzzleEditorView } from './word-tiles-puzzle-editor';
import { initialWordTilesPuzzle } from './word-tiles-puzzle-turn-status';

const INITIAL = initialWordTilesPuzzle();
const read = readPuzzle(INITIAL);
const WITH_WORDS = read.valid
  ? encodePuzzle({ ...read.value, board: CAT_AND_TOE, target: 24 })
  : INITIAL;

const meta = {
  id: 'screens-games-word-tiles-editor',
  title: 'Screens/Space/Boards/Word Tiles/Puzzle editor',
  component: WordTilesPuzzleEditorView,
  render: (args) => (
    <StoryPuzzleBuilder
      title="Word Tiles puzzle"
      description=""
      difficulty=""
      definition={args.definition}
      disabled={args.disabled}
      stage={<WordTilesPuzzleEditorView {...args} />}
    />
  ),
  tags: ['autodocs'],
  parameters: {
    appRouter: true,
    controls: { exclude: ['onChange', 'onChooseCopy'] },
  },
  args: {
    definition: INITIAL,
    disabled: false,
    onChange: fn(),
    onChooseCopy: fn(),
  },
} satisfies Meta<typeof WordTilesPuzzleEditorView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A new challenge: an empty board, a starting rack and a modest target. */
export const NewPuzzle: Story = {};

/** Words painted on the board, joined through the centre square. */
export const WithBoardWords: Story = { args: { definition: WITH_WORDS } };

/** While the shared builder saves or publishes, nothing can be edited. */
export const Disabled: Story = {
  args: { definition: WITH_WORDS, disabled: true },
};

/**
 * A draft this app cannot read points at an earlier saved copy, and opens
 * the draft's kept copies from right beside the message.
 */
export const Unreadable: Story = { args: { definition: 'not a puzzle' } };

export const BuildRelay: Story = {
  render: (args) => {
    const [definition, setDefinition] = createSignal(args.definition);
    return (
      <WordTilesPuzzleEditorView
        {...args}
        definition={definition()}
        onChange={setDefinition}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Create a three-rack relay' })
    );
    const field = await canvas.findByLabelText('Second rack');
    await userEvent.clear(field);
    await userEvent.type(field, 'cat?');
    await expect(field).toHaveValue('CAT?');
    await userEvent.click(
      canvas.getByRole('button', { name: 'Switch to one move' })
    );
    await canvas.findByRole('button', { name: 'Create a three-rack relay' });
    await expect(canvas.queryByLabelText('Second rack')).toBeNull();
  },
};
