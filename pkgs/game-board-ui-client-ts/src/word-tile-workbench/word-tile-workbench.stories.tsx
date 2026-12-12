import { Button } from '@pkgs/ui-root-client-ts/button';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { WordTileWorkbench } from './index';

const meta = {
  id: 'product-wordtileworkbench',
  title: 'Organisms/Games/Word Tiles/Workbench',
  component: WordTileWorkbench,
  tags: ['autodocs'],
} satisfies Meta<typeof WordTileWorkbench>;
export default meta;

/** Long recovery feedback wraps below the turn action at every viewport width. */
export const Recovery: StoryObj = {
  tags: ['viewport-responsive'],
  parameters: { layout: 'padded' },
  render: () => (
    <WordTileWorkbench>
      <Button title="Play word" />
      <P role="status">
        Scores 10 points. The word list could not load here; the game checks the
        words when you play.
      </P>
    </WordTileWorkbench>
  ),
};
