import type { TurnGame } from '@libs/game-session-shared-ts/game-definition';
import { offsetCell, SHIPS } from './battleship-board';
import { battleshipBots } from './battleship-bot';
import { parseFleet } from './battleship-fleet';
import { parseProposal } from './battleship-rounds';
import {
  chooseSetupShip,
  placeSetupBow,
  turnSetupShip,
} from './battleship-setup-gestures';

type Driver = Parameters<TurnGame['turnAutomation']['perform']>[0];

async function targetCell(ui: Driver, board: string, cell: string) {
  if (!(await ui.get(`${board}-region`).isVisible()))
    return ui.get(`${board}-target-${cell}`);
  const area =
    Number(cell.charAt(0) >= 'f') +
    Math.floor((Number(cell.slice(1)) - 1) / 2) * 2;
  const region = ui.get(`${board}-area-${area}`);
  await region.wait('enabled');
  await region.key('enter');
  return ui.get(`${board}-aim-${cell}`);
}

export const battleshipAutomation: TurnGame['turnAutomation'] = {
  choose: (position, random, _hand, strength = 'medium') =>
    battleshipBots.choose(position, strength, random, null),
  async perform(ui, board, proposal) {
    const request = parseProposal(proposal);
    if (!request) throw new Error('Invalid automated Battleship shot');
    await ui.get(`${board}-confirmation`).wait('visible');
    const action = request.cell;
    const target = await targetCell(ui, board, action);
    await target.wait('enabled');
    await target.key('enter');
    if (await ui.get(`${board}-patterns`).isVisible()) {
      const dc = request.round === 'row' || request.round === 'pulse' ? 1 : 0;
      const dr =
        request.round === 'column' || request.round === 'pulse' ? 1 : 0;
      const at = offsetCell(action, {
        dc: action[0] === 'j' ? -dc : dc,
        dr: action.endsWith('10') ? -dr : dr,
      });
      await ui.get(`${board}-target-${at}`).key('enter');
    }
    const lock = ui.get(`${board}-lock-on`);
    await lock.wait('visible');
    await lock.wait('hidden');
  },
  async arrange(ui, board, setup) {
    const fleet = parseFleet(setup);
    if (fleet === null) throw new Error('Invalid automated Battleship fleet');
    for (const { id } of SHIPS) {
      const piece = ui.get(`${board}-ship-${id}`);
      const bow = await piece.attribute('data-bow');
      if (bow) await ui.get(`${board}-cell-${bow}`).key('delete');
    }
    for (const ship of fleet) {
      await chooseSetupShip(ui, board, ship.ship);
      const rotate = ui.get(`${board}-ship-${ship.ship}`);
      if ((await rotate.attribute('data-orientation')) !== ship.orientation)
        await turnSetupShip(ui, board, ship.ship);
      await placeSetupBow(ui, board, ship.bow);
    }
  },
};
