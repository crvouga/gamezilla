import { KeyRoundIcon } from '@pkgs/ui-root-client-ts/icons';
import { fn } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { CatalogueGamesScreenView } from './catalogue-games-screen-view';

const meta = {
  id: 'screens-admin-puzzle-catalogues',
  title: 'Screens/Admin/Puzzle catalogues',
  component: CatalogueGamesScreenView,
  tags: ['autodocs'],
  parameters: {
    appRouter: true,
    controls: { exclude: ['games', 'denial'] },
  },
  args: {
    administration: '/admin',
    games: [
      {
        id: 'pile',
        title: 'Load pile puzzles',
        caption:
          'Upload a missing pile file, then load its puzzles into this environment.',
      },
      {
        id: 'lanterns',
        title: 'Load lantern puzzles',
        caption:
          'Upload a missing lantern file, then load its puzzles into this environment.',
      },
    ],
    onOpen: fn(),
  },
} satisfies Meta<typeof CatalogueGamesScreenView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Every game whose puzzles load from a file; each row opens its loader. */
export const Games: Story = {};

/** No registered game offers a puzzle file. */
export const Empty: Story = { args: { games: [] } };

/** A person who may not load puzzles is told why and what unlocks it. */
export const Denied: Story = {
  args: {
    denial: {
      icon: KeyRoundIcon,
      title: 'Only the puzzle team can load puzzles',
      dataSet: { testid: 'permission-denial', reason: 'not_granted' },
    },
  },
};
