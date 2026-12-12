import type { TurnGame } from '@libs/game-session-shared-ts/game-definition';
import type { ShipId } from './battleship-board';
import type { Orientation } from './battleship-fleet';

type Driver = Parameters<NonNullable<TurnGame['turnAutomation']['arrange']>>[0];

export async function chooseSetupShip(
  ui: Driver,
  board: string,
  ship: ShipId,
  keyboard = false
): Promise<void> {
  const choice = ui.get(`${board}-ship-${ship}`);
  const at = await choice.attribute('data-bow');
  if (at) {
    if ((await choice.attribute('data-selected')) !== 'true')
      await (await setupCell(ui, board, at, keyboard)).key('space');
    return;
  }
  if (await choice.attribute('data-orientation')) return;
  if (keyboard) await choice.key('space');
  else await choice.tap();
}

export async function turnSetupShip(
  ui: Driver,
  board: string,
  ship: ShipId,
  keyboard = false
) {
  const choice = ui.get(`${board}-ship-${ship}`);
  const bow = await choice.attribute('data-bow');
  if (bow) await placeSetupBow(ui, board, bow, keyboard);
  else if (keyboard) await choice.key('space');
  else await choice.tap();
}

async function setupCell(
  ui: Driver,
  board: string,
  cell: string,
  keyboard = false
) {
  const region = ui.get(`${board}-region`);
  const precise = await region.isVisible();
  if (precise) {
    const area =
      Number(cell.charAt(0) >= 'f') + Number(Number(cell.slice(1)) > 5) * 2;
    const choice = ui.get(`${board}-area-${area}`);
    if ((await choice.attribute('aria-pressed')) !== 'true') {
      if (keyboard) await choice.key('enter');
      else await choice.tap();
    }
  }
  return ui.get(`${board}-${precise ? 'precision-cell' : 'cell'}-${cell}`);
}
export async function placeSetupBow(
  ui: Driver,
  board: string,
  cell: string,
  keyboard = false
) {
  const bow = await setupCell(ui, board, cell, keyboard);
  if (keyboard) await bow.key('enter');
  else await bow.tap();
}

export async function setupBoardIsEditable(
  ui: Driver,
  board: string
): Promise<boolean> {
  return (
    (await ui.get(board).isVisible()) &&
    !(await ui.get(`${board}-locked`).isVisible())
  );
}

export async function placeShipOnSetupBoard(
  ui: Driver,
  board: string,
  placement: {
    readonly ship: ShipId;
    readonly cell: string;
    readonly orientation: Orientation;
  },
  keyboard = false
): Promise<void> {
  if (!(await setupBoardIsEditable(ui, board))) return;
  await chooseSetupShip(ui, board, placement.ship, keyboard);
  const rotate = ui.get(`${board}-ship-${placement.ship}`);
  const refusal = ui.get(`${board}-refusal`);
  const turn = () => turnSetupShip(ui, board, placement.ship, keyboard);
  let rotatedPlacedShip = false;
  if (
    (await rotate.attribute('data-orientation')) !== placement.orientation &&
    (await rotate.attribute('disabled')) === null
  ) {
    const placed = !!(await rotate.attribute('data-bow'));
    await turn();
    rotatedPlacedShip = placed && !(await refusal.isVisible());
  }
  await placeSetupBow(ui, board, placement.cell, keyboard);
  if (rotatedPlacedShip && (await refusal.isVisible())) await turn();
}
