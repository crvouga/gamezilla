import {
  GamePreferencesDevice,
  type SavedPreference,
} from '@libs/game-menu-client-ts/game-preferences-device';
import {
  BOARD_CONTROLS_EXCLUDE,
  boardArgs,
  type GameTableStory,
  renderGameTable,
} from '@libs/game-session-client-ts/game-frame-table.example';
import { LIGHT_CYCLES_SEATS } from '@libs/light-cycles-shared-ts/light-cycles-config';
import {
  lightCyclesPositionCodec,
  lightCyclesStart,
} from '@libs/light-cycles-shared-ts/light-cycles-position';
import type { GameSimulationControls } from '@pkgs/turn-game-shared-ts/game-presentation';
import type { JSX } from '@solidjs/web';
import { fn } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { LightCyclesBoardView } from './light-cycles-board-view';
import { lightCyclesTrioClient } from './light-cycles-game-client';
import {
  lightCyclesCameraPreference,
  lightCyclesRiderSizePreference,
  lightCyclesTouchPadsPreference,
  lightCyclesTurnPreviewPreference,
} from './light-cycles-preferences';

const TRIO = LIGHT_CYCLES_SEATS[3];
const start = lightCyclesStart(3, 3);
const RIDING = lightCyclesPositionCodec(3).encode({
  ...start,
  phase: 'running',
  phaseTick: 1,
  riders: start.riders.map((rider) =>
    rider.seat === 'white' ? { ...rider, turns: ['up'] } : rider
  ),
});

const simulation: GameSimulationControls = {
  paused: false,
  stale: false,
  sides: ['white'],
  onInput: fn(),
  onRelease: fn(),
};

function preferenceTable(
  saved: readonly SavedPreference[],
  args: Parameters<typeof renderGameTable>[2],
  context: Parameters<typeof renderGameTable>[3]
): JSX.Element {
  return (
    <GamePreferencesDevice saved={saved}>
      {renderGameTable(lightCyclesTrioClient.presentation, TRIO, args, context)}
    </GamePreferencesDevice>
  );
}

const meta = {
  id: 'screens-games-light-cycles-preferences',
  title: 'Screens/Space/Boards/Light Cycles/Preferences',
  component: LightCyclesBoardView,
  tags: ['autodocs'],
  parameters: {
    appRouter: true,
    controls: { exclude: [...BOARD_CONTROLS_EXCLUDE] },
    table: { turns: false } satisfies GameTableStory,
  },
  args: boardArgs(RIDING, { simulation }),
} satisfies Meta<typeof LightCyclesBoardView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Defaults: Story = {
  render: (args, context) => preferenceTable([], args, context),
};

export const WholeArena: Story = {
  render: (args, context) =>
    preferenceTable([[lightCyclesCameraPreference, 'arena']], args, context),
};

export const RegularRiders: Story = {
  render: (args, context) =>
    preferenceTable(
      [[lightCyclesRiderSizePreference, 'regular']],
      args,
      context
    ),
};

export const LargeRiders: Story = {
  render: (args, context) =>
    preferenceTable([[lightCyclesRiderSizePreference, 'large']], args, context),
};

export const WithoutSteeringPads: Story = {
  render: (args, context) =>
    preferenceTable([[lightCyclesTouchPadsPreference, false]], args, context),
};

export const WithoutQueuedTurns: Story = {
  render: (args, context) =>
    preferenceTable([[lightCyclesTurnPreviewPreference, false]], args, context),
};
