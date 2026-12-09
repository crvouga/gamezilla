import { GamePreferenceRows } from '@libs/game-menu-client-ts/game-settings-controls';
import { GameSettingsScreenView } from '@libs/game-menu-client-ts/game-settings-screen-view';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import {
  lightCyclesCameraPreference,
  lightCyclesRiderSizePreference,
  lightCyclesTouchPadsPreference,
  lightCyclesTurnPreviewPreference,
} from './light-cycles-preferences';

const meta = {
  id: 'tmp-light-cycles-settings',
  title: 'Tmp/Light Cycles Settings',
  component: GameSettingsScreenView,
  parameters: { appRouter: true },
} satisfies Meta<typeof GameSettingsScreenView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const View: Story = {
  args: {
    place: { screen: 'settings/view' },
    title: 'View',
    rows: [],
    onOpen: () => undefined,
  },
  render: (args) => (
    <GameSettingsScreenView
      {...args}
      controls={
        <GamePreferenceRows
          gameId="light-cycles"
          place={{ screen: 'settings/view' }}
          preferences={[
            lightCyclesCameraPreference,
            lightCyclesRiderSizePreference,
          ]}
        />
      }
    />
  ),
};

export const Steering: Story = {
  args: {
    place: { screen: 'settings/steering' },
    title: 'Steering',
    rows: [],
    onOpen: () => undefined,
  },
  render: (args) => (
    <GameSettingsScreenView
      {...args}
      controls={
        <GamePreferenceRows
          gameId="light-cycles"
          place={{ screen: 'settings/steering' }}
          preferences={[
            lightCyclesTouchPadsPreference,
            lightCyclesTurnPreviewPreference,
          ]}
        />
      }
    />
  ),
};
