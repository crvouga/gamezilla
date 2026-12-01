import { ExampleRoot } from '@pkgs/ui-root-client-ts/fixtures/example-root';
import { Surface } from '@pkgs/ui-root-client-ts/surface';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { GameScreen } from './index';

const meta = {
  id: 'templates-game-compact-inset',
  title: 'Templates/Games/GameScreen compact inset',
  component: GameScreen,
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;

function Workspace(props: { inset: 'standard' | 'narrow' | 'narrowest' }) {
  return (
    <ExampleRoot grow>
      <GameScreen
        screenId="precision-inset"
        title="Precision board"
        compactInset={props.inset}
      >
        <Surface
          tone="muted"
          padding="sm"
          dataSet={{ testid: 'precision-workspace' }}
        >
          <P>Board workspace</P>
          <P>The frame keeps one scroll owner and a readable board edge.</P>
        </Surface>
      </GameScreen>
    </ExampleRoot>
  );
}

export const Standard: StoryObj = {
  render: () => <Workspace inset="standard" />,
};
export const Narrow: StoryObj = { render: () => <Workspace inset="narrow" /> };
/** 4px only below 360px; the standard 16px on wider compact screens. */
export const Narrowest: StoryObj = {
  render: () => <Workspace inset="narrowest" />,
};
