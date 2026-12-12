import type { TurnGame } from '@libs/game-session-shared-ts/game-definition';
import { SHIPS } from './battleship-board';
import { battleshipBots } from './battleship-bot';
import { parseFleet } from './battleship-fleet';
import { parseProposal } from './battleship-rounds';
import { chooseSetupShip, placeSetupBow } from './battleship-setup-gestures';

export const battleshipAutomation: TurnGame['turnAutomation'] = {
  choose: (position, random, _hand, strength = 'medium') =>
    battleshipBots.choose(position, strength, random, null),
  async perform(ui, board, proposal) {
    const request = parseProposal(proposal);
    if (!request) throw new Error('Invalid automated Battleship shot');
    await ui.get(`${board}-confirmation`).wait('visible');
    const action = request.cell;
    if (request.round !== 'single')
      await ui.get(`${board}-round-${request.round}`).tap();
    const precise = await ui.get(`${board}-region`).isVisible();
    if (precise) {
      const area =
        Number(action.charAt(0) >= 'f') +
        Math.floor((Number(action.slice(1)) - 1) / 2) * 2;
      const region = ui.get(`${board}-area-${area}`);
      await region.wait('enabled');
      await region.key('enter');
    }
    const target = ui.get(`${board}-${precise ? 'aim' : 'target'}-${action}`);
    await target.wait('enabled');
    await target.key('enter');
    const lock = ui.get(`${board}-lock-on`);
    await lock.wait('visible');
    await lock.wait('hidden');
  },
  async arrange(ui, board, setup) {
    const fleet = parseFleet(setup);
    if (fleet === null) throw new Error('Invalid automated Battleship fleet');
    for (const { id } of SHIPS) {
      await chooseSetupShip(ui, board, id);
      const remove = ui.get(`${board}-remove`);
      if (await remove.isVisible()) await remove.tap();
    }
    for (const ship of fleet) {
      await chooseSetupShip(ui, board, ship.ship);
      const rotate = ui.get(`${board}-rotate`);
      if ((await rotate.attribute('data-orientation')) !== ship.orientation)
        await rotate.tap();
      await placeSetupBow(ui, board, ship.bow);
    }
  },
};
