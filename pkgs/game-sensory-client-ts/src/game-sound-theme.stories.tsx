import { useGameCuePort } from '@pkgs/turn-game-client-ts/game-cue-port';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { ExampleRoot } from '@pkgs/ui-root-client-ts/fixtures/example-root';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { GameSensoryProvider } from './game-sound-theme';

function SampleCueButton() {
  const cues = useGameCuePort();
  return <Button title="Trigger win cue" onClick={() => cues.play('win')} />;
}

const meta = {
  id: 'foundations-game-sensory-provider',
  title: 'Foundations/GameSensoryProvider',
  component: GameSensoryProvider,
  tags: ['autodocs'],
} satisfies Meta<typeof GameSensoryProvider>;

export default meta;

/** Encapsulates arbitrated game audio cues and synchronized haptic bursts. */
export const Default: StoryObj = {
  render: () => (
    <ExampleRoot>
      <GameSensoryProvider>
        <P>Game sensory arbitration active.</P>
        <SampleCueButton />
      </GameSensoryProvider>
    </ExampleRoot>
  ),
};
