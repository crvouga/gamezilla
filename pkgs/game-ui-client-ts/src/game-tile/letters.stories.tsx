import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { GameTile } from './index';

const meta = {
  parameters: { layout: 'padded' },
  id: 'games-word-tiles-artwork',
  title: 'Organisms/Games/Word Tiles/Artwork',
  component: GameTile,
  args: { motif: 'letters' },
  tags: ['autodocs'],
} satisfies Meta<typeof GameTile>;
export default meta;

export const Row: StoryObj<typeof meta> = { args: { size: 'md' } };
export const Title: StoryObj<typeof meta> = { args: { size: 'lg' } };
export const Featured: StoryObj<typeof meta> = { args: { size: 'xl' } };
export const AppIcon: StoryObj<typeof meta> = {
  tags: ['viewport-responsive'],
  args: { size: 'hero' },
};
