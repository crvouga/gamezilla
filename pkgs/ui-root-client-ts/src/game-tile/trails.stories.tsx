import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { StackHorizontal } from '../stack';
import { GameTile } from './index';

const meta = {
  id: 'games-light-cycles-artwork',
  title: 'Organisms/Games/Light Cycles/Artwork',
  component: GameTile,
  tags: ['autodocs'],
  args: { motif: 'trails' },
} satisfies Meta<typeof GameTile>;
export default meta;

/** The same composition at picker, feature and responsive menu sizes. */
export const Sizes: StoryObj<typeof meta> = {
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
