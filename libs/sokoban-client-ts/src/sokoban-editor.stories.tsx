import { StoryPuzzleBuilder } from '@libs/game-puzzle-client-ts/content-builder-story.example';
import type { PuzzleEditorProps } from '@libs/game-puzzle-client-ts/puzzle-content-client';
import { initialSokobanDefinition } from '@libs/sokoban-shared-ts/sokoban-board-edits';
import { useArgs } from 'storybook/preview-api';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { SokobanEditor } from './sokoban-editor';
import { TWO_CRATES } from './sokoban-player.example';

function renderInBuilder(
  args: PuzzleEditorProps,
  onChange = args.onChange,
  undoable = false
) {
  return (
    <StoryPuzzleBuilder
      title="Two crates"
      description="Push both crates onto the goals on the right."
      difficulty="Easy"
      definition={args.definition}
      disabled={args.disabled}
      undoable={undoable}
      stage={<SokobanEditor {...args} onChange={onChange} />}
    />
  );
}

const meta = {
  id: 'screens-games-sokoban-editor',
  title: 'Screens/Space/Boards/Sokoban/Editor',
  component: SokobanEditor,
  tags: ['autodocs'],
  render: (args) => renderInBuilder(args),
  parameters: { appRouter: true, controls: { exclude: ['onChange'] } },
  args: {
    definition: initialSokobanDefinition(),
    disabled: false,
    onChange: fn(),
  },
} satisfies Meta<typeof SokobanEditor>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A new board: one worker, one crate, one goal inside walls. */
export const NewBoard: Story = {};

/** A larger draft with two crates and two goals. */
export const TwoCrates: Story = { args: { definition: TWO_CRATES } };

function renderLive(args: PuzzleEditorProps) {
  const [, updateArgs] = useArgs();
  return renderInBuilder(
    args,
    (definition) => {
      args.onChange(definition);
      updateArgs({ definition });
    },
    true
  );
}

/** Remove the worker and correct the draft with a different worker position. */
export const EditAndCorrect: Story = {
  args: { definition: TWO_CRATES },
  render: renderLive,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByTestId('sokoban-tool-erase'));
    await userEvent.click(canvas.getByTestId('sokoban-square-B4'));
    await expect(
      await canvas.findByTestId('sokoban-correction-needs_worker')
    ).toBeVisible();
    await userEvent.click(canvas.getByTestId('sokoban-tool-worker'));
    await userEvent.click(canvas.getByTestId('sokoban-square-B3'));
    await expect(await canvas.findByTestId('sokoban-ready')).toBeVisible();
    await expect(canvas.getByTestId('sokoban-square-B3')).toHaveAttribute(
      'data-identity',
      'three'
    );
  },
};

/** No worker and more goals than crates: the corrections it needs are listed. */
export const NeedsCorrections: Story = {
  args: {
    definition: JSON.stringify({
      format: 1,
      rows: ['######', '#    #', '# $..#', '#    #', '######'],
    }),
  },
};

/** While the shared builder saves, no tool or square can be used. */
export const Disabled: Story = { args: { disabled: true } };

/** A draft this app cannot read points at an earlier saved draft. */
export const Unreadable: Story = {
  args: { definition: 'not a board', onChooseCopy: fn() },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Choose a saved copy' })
    );
    await expect(args.onChooseCopy).toHaveBeenCalledOnce();
  },
};

/** A crate dropped on a wall is refused, with the reason, and nothing changes. */
export const RefusedPlacement: Story = {
  args: { definition: TWO_CRATES },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByTestId('sokoban-tool-crate'));
    await userEvent.click(canvas.getByTestId('sokoban-square-A1'));
    await expect(
      await canvas.findByTestId('sokoban-edit-refusal')
    ).toHaveTextContent('The worker and crates stand only on floor or goals.');
    await expect(args.onChange).not.toHaveBeenCalled();
  },
};

/**
 * The board shrunk to two columns: the notice names the crates the smaller
 * board removed, and the corrections it now needs are listed.
 */
export const ShrunkBoard: Story = {
  args: { definition: TWO_CRATES },
  render: renderLive,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toggle = canvas.getByTestId('sokoban-size-toggle');
    if (toggle.getAttribute('aria-expanded') !== 'true')
      await userEvent.click(toggle);
    const columns = await canvas.findByRole('textbox', { name: 'Columns' });
    await userEvent.clear(columns);
    await userEvent.type(columns, '2');
    await userEvent.click(canvas.getByTestId('sokoban-resize'));
    await expect(await canvas.findByTestId('sokoban-removed')).toBeVisible();
    await expect(
      await canvas.findByTestId('sokoban-corrections')
    ).toBeVisible();
  },
};
