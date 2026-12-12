import { GameSetupPlace } from '@libs/game-session-client-ts/game-frame-table.example';
import { ScrollView } from '@pkgs/ui-root-client-ts/scroll-view';
import type { JSX } from '@solidjs/web';
import { type ComponentProps, createSignal, Show } from 'solid-js';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { BattleshipSetupBoard } from './battleship-setup-board';
import {
  checkSetupPlacementBounds,
  checkSetupRecovery,
  checkSetupScreenOnPhone,
  checkSetupWorkspace,
  chooseSetupRegion,
  repositionEnlargedShip,
} from './battleship-setup-placement.example';

const FULL_FLEET =
  'fleet:carrier@a1h;battleship@a3v;cruiser@c3v;submarine@e3v;destroyer@g3v';

type SetupStoryArgs = ComponentProps<typeof BattleshipSetupBoard>;

function SetupBoard(props: {
  readonly args: SetupStoryArgs;
  readonly fleet: string;
  readonly onFleet: (fleet: string) => void;
}): JSX.Element {
  return (
    <Show when={props.args.initialPlacement} keyed>
      <BattleshipSetupBoard
        {...props.args}
        setup={props.fleet}
        onChange={(value) => {
          props.onFleet(value);
          props.args.onChange(value);
        }}
      />
    </Show>
  );
}

function renderBareSetup(args: SetupStoryArgs): JSX.Element {
  const [fleet, setFleet] = createSignal(args.setup);
  return (
    <ScrollView grow paddingX="lg" paddingY="sm">
      <SetupBoard args={args} fleet={fleet()} onFleet={setFleet} />
    </ScrollView>
  );
}

function fleetComplete(fleet: string): boolean {
  return fleet.split(';').filter((ship) => ship.includes('@')).length === 5;
}

const meta = {
  id: 'screens-games-battleship-setup',
  title: 'Screens/Space/Boards/Battleship/Fleet setup',
  component: BattleshipSetupBoard,
  tags: ['autodocs'],
  render: (args) => {
    const [fleet, setFleet] = createSignal(args.setup);
    return (
      <GameSetupPlace
        title="Battleship"
        complete={fleetComplete(fleet())}
        locked={args.locked}
        setupBoard={
          <SetupBoard args={args} fleet={fleet()} onFleet={setFleet} />
        }
      />
    );
  },
  parameters: {
    appRouter: true,
    controls: { exclude: ['onChange'] },
  },
  argTypes: {
    initialPlacement: {
      control: 'select',
      options: ['full', 'enlarged'],
    },
  },
  args: {
    initialPlacement: 'full',
    setup: '',
    side: 'white',
    locked: false,
    onChange: fn(),
    testId: 'game-session-setup',
  },
} satisfies Meta<typeof BattleshipSetupBoard>;
export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Nothing placed: the whole board, as in every big Battleship game, with the
 * Carrier chosen first, across, and every cell taking its bow.
 */
export const Empty: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.queryByTestId('game-session-setup-precision')
    ).toBeNull();
    await expect(
      canvas.getByTestId('game-session-setup-progress')
    ).toHaveTextContent('0 of 5 ships placed');
    await expect(
      canvas.getByTestId('game-session-setup-ship-carrier')
    ).toBeChecked();
  },
};

/** The first choice on an empty board places the Carrier with its bow there. */
export const FirstShipPlaced: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const bow = canvas.getByTestId('game-session-setup-cell-a1');
    await userEvent.click(bow);
    await expect(bow).toHaveAccessibleName('A1: Carrier');
  },
};

/** Two ships placed; the next unplaced ship is chosen and the count says how far along. */
export const Partial: Story = {
  args: { setup: 'fleet:carrier@a1h;battleship@a3v' },
};

/** All five ships placed: the fleet is ready to be locked in. */
export const Complete: Story = { args: { setup: FULL_FLEET } };

/** A ready fleet is locked: it says so, and no ship can be chosen or moved. */
export const Locked: Story = { args: { setup: FULL_FLEET, locked: true } };

/**
 * A placed ship chosen again: the Destroyer, already at G3 down, offers
 * Rotate and Remove, and the guidance says how to move it.
 */
export const PlacedShipChosen: Story = {
  args: { initialPlacement: 'full', setup: FULL_FLEET },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByTestId('game-session-setup-ship-destroyer')
    );
    await expect(
      await canvas.findByTestId('game-session-setup-remove')
    ).toBeVisible();
    await expect(args.onChange).not.toHaveBeenCalled();
  },
};

/** A Carrier with its bow at J1 would run off the board: refused, with the reason. */
export const RefusedOffBoard: Story = {
  args: { initialPlacement: 'full' },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByTestId('game-session-setup-cell-j1')
    );
    await expect(
      await canvas.findByTestId('game-session-setup-refusal')
    ).toHaveTextContent('run off the board');
    await expect(args.onChange).not.toHaveBeenCalled();
  },
};

/** Choosing a cell places the chosen ship with its bow there. */
export const PlaceAShip: Story = {
  args: { initialPlacement: 'full' },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByTestId('game-session-setup-cell-b2')
    );
    await expect(args.onChange).toHaveBeenCalledWith('fleet:carrier@b2h');
    const bow = canvas.getByTestId('game-session-setup-cell-b2');
    const stern = canvas.getByTestId('game-session-setup-cell-f2');
    await expect(bow).toHaveAttribute('data-edge-left', 'true');
    await expect(bow).toHaveAttribute('data-edge-right', 'false');
    await expect(stern).toHaveAttribute('data-edge-right', 'true');
  },
};

/** Place every ship, recover an overlap, then rearrange the completed fleet. */
export const ArrangeFullFleet: Story = {
  args: { initialPlacement: 'full' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const click = async (suffix: string) =>
      userEvent.click(
        await canvas.findByTestId(`game-session-setup-${suffix}`)
      );
    const progress = await canvas.findByTestId('game-session-setup-progress');
    await click('cell-a1');
    await expect(progress).toHaveTextContent('1 of 5 ships placed');
    await click('cell-a1');
    await expect(
      await canvas.findByTestId('game-session-setup-refusal')
    ).toBeVisible();
    await expect(progress).toHaveTextContent('1 of 5 ships placed');
    await expect(
      await canvas.findByTestId('game-session-setup-cell-a1')
    ).toHaveAccessibleName('A1: Carrier');
    await click('rotate');
    await click('cell-a3');
    await expect(
      canvas.queryByTestId('game-session-setup-refusal')
    ).not.toBeInTheDocument();
    await click('cell-c3');
    await click('cell-e3');
    await click('cell-g3');
    await expect(progress).toHaveTextContent('All five ships placed');
    await expect(
      await canvas.findByTestId('game-session-setup-cell-g4')
    ).toHaveAccessibleName('G4: Destroyer');
    await click('ship-destroyer');
    await click('remove');
    await expect(progress).toHaveTextContent('4 of 5 ships placed');
    await expect(
      await canvas.findByTestId('game-session-setup-cell-g4')
    ).toHaveAccessibleName('G4: open water');
    await click('cell-i7');
    await expect(progress).toHaveTextContent('All five ships placed');
    await expect(
      await canvas.findByTestId('game-session-setup-cell-i8')
    ).toHaveAccessibleName('I8: Destroyer');
  },
};

async function openEnlargedPicker(canvasElement: HTMLElement): Promise<void> {
  const canvas = within(canvasElement);
  if (!canvas.queryByTestId('game-session-setup-precision'))
    await userEvent.click(canvas.getByTestId('game-session-setup-enlarge'));

  await expect(
    canvas.getByRole('button', { name: /^Ship to place:/ })
  ).toBeVisible();
  await expect(
    canvas.getByText('Choose region', { exact: true })
  ).toBeVisible();
  await checkSetupWorkspace(canvasElement);
}

async function placeFirstEnlargedShips(
  canvasElement: HTMLElement
): Promise<void> {
  const canvas = within(canvasElement);
  const bow = await canvas.findByTestId('game-session-setup-precision-cell-a1');
  await checkSetupPlacementBounds(bow);
  await userEvent.click(bow);
  await expect(
    await canvas.findByTestId('game-session-setup-progress')
  ).toHaveTextContent('1 of 5 ships placed');
  await expect(
    await canvas.findByTestId('game-session-setup-cell-e1')
  ).toHaveAccessibleName('E1: Carrier');
  await checkSetupPlacementBounds(bow);
  const previousTop = canvas
    .getByTestId('game-session-setup-precision')
    .getBoundingClientRect().top;
  await userEvent.keyboard('{Enter}');
  await checkSetupRecovery(canvasElement, previousTop);
  await expect(
    await canvas.findByTestId('game-session-setup-refusal')
  ).toBeVisible();
  await checkSetupPlacementBounds(
    canvas.getByTestId('game-session-setup-precision-cell-a3')
  );
  await userEvent.keyboard('r{ArrowDown}{ArrowDown}{Enter}');
  await expect(
    await canvas.findByTestId('game-session-setup-cell-a6')
  ).toHaveAccessibleName('A6: Battleship');
  await expect(
    await canvas.findByTestId('game-session-setup-progress')
  ).toHaveTextContent('2 of 5 ships placed');
}

async function placeRemainingEnlargedShips(
  canvasElement: HTMLElement
): Promise<void> {
  const canvas = within(canvasElement);
  await chooseSetupRegion(canvasElement, 'F–J / 1–5');
  const cruiser = canvas.getByTestId('game-session-setup-precision-cell-g2');
  await checkSetupPlacementBounds(cruiser);
  await userEvent.click(cruiser);
  await chooseSetupRegion(canvasElement, 'A–E / 6–10');
  await userEvent.click(canvas.getByTestId('game-session-setup-rotate'));
  const submarine = canvas.getByTestId('game-session-setup-precision-cell-b8');
  await checkSetupPlacementBounds(submarine);
  await userEvent.click(submarine);
  await chooseSetupRegion(canvasElement, 'A–E / 1–5');
  const last = await canvas.findByTestId(
    'game-session-setup-precision-cell-b2'
  );
  await checkSetupWorkspace(canvasElement);
  await checkSetupPlacementBounds(last);
  await userEvent.click(last);
  await expect(
    await canvas.findByTestId('game-session-setup-progress')
  ).toHaveTextContent('All five ships placed');
  await expect(
    await canvas.findByTestId('game-session-setup-cell-c2')
  ).toHaveAccessibleName('C2: Destroyer');
}

/** Enlarged cells place the real fleet and preserve it after a refused overlap. */
export const EnlargedPlacement: Story = {
  render: renderBareSetup,
  play: async ({ canvasElement }) => {
    await openEnlargedPicker(canvasElement);
    await placeFirstEnlargedShips(canvasElement);
    await placeRemainingEnlargedShips(canvasElement);
    await expect(
      within(canvasElement).getByRole('button', { name: /^Ship to place:/ })
    ).toHaveTextContent('Choose a ship to reposition');
    await checkSetupWorkspace(canvasElement);
    await repositionEnlargedShip(canvasElement);
  },
};

/** One direct region press replaces opening a dropdown and choosing its option. */
export const SpatialRegionSelection: Story = {
  render: renderBareSetup,
  args: { initialPlacement: 'enlarged', setup: 'fleet:carrier@a1h' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await checkSetupWorkspace(canvasElement);
    await chooseSetupRegion(canvasElement, 'F–J / 6–10');
    await checkSetupWorkspace(canvasElement);
    const cell = canvas.getByTestId('game-session-setup-precision-cell-f6');
    await checkSetupPlacementBounds(cell);
    await userEvent.click(cell);
    await expect(
      canvas.getByTestId('game-session-setup-cell-i6')
    ).toHaveAccessibleName('I6: Battleship');
  },
};

/**
 * The fleet on the app's set-up screen, under its dock: a phone reads every
 * command whole and keeps the map, the commands and the grid above the dock.
 */
export const OnTheSetupScreen: Story = {
  play: async ({ canvasElement }) => {
    if (window.innerWidth >= 640) return;
    await checkSetupScreenOnPhone(canvasElement);
  },
};
