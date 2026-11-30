import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { StackHorizontal } from '../stack';
import { GameTile } from './index';

export default {
  id: 'games-shared-quoridor-icon',
  title: 'Organisms/Games/Shared/GameTile Quoridor',
  component: GameTile,
  args: { motif: 'walls' },
} satisfies Meta<typeof GameTile>;

/** The same timber, sand and pawn composition at navigation and menu sizes. */
export const Sizes: StoryObj<typeof GameTile> = {
  tags: ['viewport-responsive'],
  render: () => (
    <StackHorizontal gap="lg" align="center">
      <GameTile motif="walls" size="md" />
      <GameTile motif="walls" size="hero" />
    </StackHorizontal>
  ),
};
