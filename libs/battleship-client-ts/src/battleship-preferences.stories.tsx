import { encodeBattleshipPosition } from '@libs/battleship-shared-ts/battleship-position';
import {
  BOARD_CONTROLS_EXCLUDE,
  boardArgs,
  type GameTableStory,
  renderGameTable,
} from '@libs/game-session-client-ts/game-frame-table.example';
import { asKeyword, type Keyword } from '@pkgs/keyword-shared-ts/keyword';
import { KvProvider } from '@pkgs/kv-root-client-ts/solid';
import type { Kv, KvRecord } from '@pkgs/kv-root-shared-ts/interface';
import { TWO_PLAYER_SIDES } from '@pkgs/turn-game-shared-ts/game-rules';
import { expect, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { BattleshipBoard } from './battleship-board';
import { battleshipPresentation } from './battleship-presentation';
import { outlastLockOn } from './battleship-targeting.example';

const FLEET =
  'fleet:carrier@a1h;battleship@a3h;cruiser@a5h;submarine@a7h;destroyer@a9h';
const VALUE = asKeyword('ui.prefs/value');

function deviceKeeping(names: readonly string[]): Kv {
  const saved = new Map<Keyword, KvRecord>(
    names.map((name) => [
      asKeyword(`ui.prefs/game-battleship-${name}`),
      { [VALUE]: false },
    ])
  );
  const kv: Kv = {
    get: (key: Keyword) => Promise.resolve(saved.get(key) ?? null),
    put: (key: Keyword, value: KvRecord) => {
      saved.set(key, value);
      return Promise.resolve();
    },
    zap: (key: Keyword) => {
      saved.delete(key);
      return Promise.resolve();
    },
    tx: (fn) => fn(kv),
  };
  return kv;
}

function switchedOff(parameters: Readonly<Record<string, unknown>>) {
  const names = parameters['switchedOff'];
  return Array.isArray(names)
    ? names.filter((name): name is string => typeof name === 'string')
    : [];
}

const meta = {
  id: 'screens-games-battleship-preferences',
  title: 'Screens/Space/Boards/Battleship/Preferences',
  component: BattleshipBoard,
  render: (args, context) => (
    <KvProvider value={deviceKeeping(switchedOff(context.parameters))}>
      {renderGameTable(battleshipPresentation, TWO_PLAYER_SIDES, args, {
        parameters: context.parameters,
      })}
    </KvProvider>
  ),
  parameters: {
    appRouter: true,
    controls: { exclude: [...BOARD_CONTROLS_EXCLUDE] },
    table: { turn: 'white' } satisfies GameTableStory,
  },
  args: boardArgs(encodeBattleshipPosition([]), {
    interactive: true,
    setup: FLEET,
  }),
} satisfies Meta<typeof BattleshipBoard>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A tap locks on to the cell, and the shot fires once the lock-on runs out. */
export const FiringOnTap: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('Tap a cell to fire')).toBeVisible();
    await userEvent.click(canvas.getByTestId('game-session-board-target-e5'));
    await expect(args.onAction).not.toHaveBeenCalled();
    outlastLockOn(canvasElement);
    await expect(args.onAction).toHaveBeenCalledWith('e5');
  },
};

export const BareBoard: Story = {
  parameters: { switchedOff: ['coordinates', 'aiming-guides'] },
  play: async ({ canvasElement }) => {
    const grid = await within(canvasElement).findByTestId(
      'game-session-board-target-grid'
    );
    await expect(grid.querySelectorAll('[data-corner]')).toHaveLength(0);
  },
};
