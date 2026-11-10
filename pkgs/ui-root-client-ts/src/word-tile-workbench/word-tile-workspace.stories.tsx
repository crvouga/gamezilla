import { fn } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { Button } from '../button/index';
import { P } from '../text/index';
import { TileRack } from '../tile-rack/index';
import { WordTileBoardWordExample } from '../word-tile-board/word-tile-board.example';
import { WordTileWorkbench } from './index';
import { WordTileWorkspace } from './word-tile-workspace';

const meta = {
  id: 'product-wordtileworkspace',
  title: 'Games/Word Tiles/Workspace',
  component: WordTileWorkspace,
  tags: ['autodocs'],
} satisfies Meta<typeof WordTileWorkspace>;
export default meta;

const RACK = ['S', 'E', 'A'].map((letter, n) => ({
  id: String(n),
  letter,
  points: 1,
  selected: false,
  placed: false,
  label: `${letter}, 1 point`,
  enabled: true,
}));

/** A seat's turn: stacked above the board on phones, the board beside its tools when wide. */
export const Turn: StoryObj = {
  tags: ['viewport-responsive'],
  parameters: { controls: { disable: true } },
  render: () => (
    <WordTileWorkspace
      notice={<P tone="secondary">Your turn. Place tiles in one line.</P>}
      rack={
        <TileRack
          label="Your rack"
          testId="workspace-rack"
          tiles={RACK}
          onActivate={fn()}
        />
      }
      actions={
        <WordTileWorkbench>
          <Button title="Play word" />
        </WordTileWorkbench>
      }
      feedback={<P role="status">Scores 6 points.</P>}
      board={<WordTileBoardWordExample />}
    />
  ),
};

/** A finished game keeps the board for review and gives it less room. */
export const Finished: StoryObj = {
  tags: ['viewport-responsive'],
  parameters: { controls: { disable: true } },
  render: () => (
    <WordTileWorkspace
      finished
      rack={<P tone="secondary">Racks stay private to their players.</P>}
      board={<WordTileBoardWordExample />}
    />
  ),
};
