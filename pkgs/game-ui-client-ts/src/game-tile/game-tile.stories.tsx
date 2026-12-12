import { StackHorizontal } from '@pkgs/ui-root-client-ts/stack';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import Example from './game-tile.example';
import { GameTile } from './index';

const meta = {
  id: 'games-shared-game-tile',
  title: 'Organisms/Games/Shared/GameTile',
  component: GameTile,
  tags: ['autodocs'],
} satisfies Meta;
export default meta;

/** Every motif at row, name and card-face size, and the title lockup. */
export const Motifs: StoryObj = {
  parameters: { controls: { disable: true } },
  render: () => <Example />,
};

/** Battleship's full icon composition at row and menu sizes. */
export const FleetIcon: StoryObj = {
  parameters: { layout: 'padded' },
  tags: ['viewport-responsive'],
  args: { motif: 'fleet', size: 'hero' },
};

/** The paper fan stays readable beside a title and above the game menu. */
export const HeartsIcon: StoryObj<typeof meta> = {
  parameters: { layout: 'padded' },
  args: { motif: 'cards', size: 'hero' },
  tags: ['viewport-responsive'],
};

export const HeartsRowIcon: StoryObj<typeof meta> = {
  parameters: { layout: 'padded' },
  args: { motif: 'cards', size: 'md' },
};

/** The ivory king and walnut knight stay distinct at row and icon sizes. */
export const ChessIcon: StoryObj = {
  parameters: { layout: 'padded' },
  tags: ['viewport-responsive'],
  render: () => <GameTile motif="checkered" size="hero" />,
};
export const ChessRow: StoryObj = {
  parameters: { layout: 'padded' },
  render: () => <GameTile motif="checkered" size="md" />,
};

/** Full-size Connect Four app artwork uses the same cobalt and stamped discs as play. */
export const DiscsAppIcon: StoryObj = {
  parameters: { layout: 'padded' },
  args: { motif: 'discs', size: 'hero' },
  tags: ['viewport-responsive'],
};

/** Sokoban's loading-bay icon at its smallest and menu sizes. */
export const Sokoban: StoryObj = {
  parameters: { layout: 'padded' },
  tags: ['viewport-responsive'],
  args: { motif: 'crates', size: 'hero' },
  render: (args) => <GameTile {...args} motif="crates" />,
};

/** Sand and timber artwork at navigation and menu sizes. */
export const QuoridorIcon: StoryObj = {
  parameters: { layout: 'padded' },
  tags: ['viewport-responsive'],
  render: () => (
    <StackHorizontal gap="lg" align="center">
      <GameTile motif="walls" size="md" />
      <GameTile motif="walls" size="hero" />
    </StackHorizontal>
  ),
};

/** The Light Cycles icon at picker, feature and responsive menu sizes. */
export const LightCyclesArtwork: StoryObj<typeof meta> = {
  parameters: { layout: 'padded' },
  args: { motif: 'trails' },
  tags: ['viewport-responsive'],
  render: () => (
    <StackHorizontal gap="xl" align="center" wrap>
      <GameTile motif="trails" />
      <GameTile motif="trails" size="lg" />
      <GameTile motif="trails" size="xl" />
      <GameTile motif="trails" size="hero" />
    </StackHorizontal>
  ),
};

/** Matching slate and cable artwork at navigation and menu sizes. */
export const LinkedPaths: StoryObj = {
  parameters: { layout: 'padded' },
  render: () => (
    <>
      <GameTile motif="paths" size="md" />
      <GameTile motif="paths" size="hero" />
    </>
  ),
};

export const PongAppIcon: StoryObj = {
  parameters: { layout: 'padded' },
  tags: ['viewport-responsive'],
  render: () => <GameTile motif="court" size="hero" />,
};
export const PongRowIcon: StoryObj = {
  parameters: { layout: 'padded' },
  render: () => <GameTile motif="court" size="md" />,
};
