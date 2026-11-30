import type { TurnGame } from '@libs/game-session-shared-ts/game-definition';
import { parseProposal } from './word-tiles-action';
import { cellName } from './word-tiles-board';
import { wordTilesBots } from './word-tiles-rules';

export const wordTilesAutomation: TurnGame['turnAutomation'] = {
  choose: (position, random, hand, strength = 'medium') =>
    wordTilesBots.choose(position, strength, random, hand),
  async perform(ui, board, action) {
    const proposal = parseProposal(action);
    if (proposal === null)
      throw new Error(`not a Word Tiles proposal: ${action}`);
    const tap = async (id: string) => {
      const control = ui.get(`${board}-${id}`);
      await control.wait('enabled');
      await control.tap();
    };
    if (proposal.kind === 'pass' || proposal.kind === 'exchange') {
      const more = ui.get(`${board}-more`);
      await more.wait('enabled');
      if ((await more.attribute('aria-expanded')) !== 'true') await more.tap();
    }
    if (proposal.kind === 'pass') return tap('pass');
    if (proposal.kind === 'exchange') {
      await tap('exchange');
      for (const tile of proposal.tiles) await tap(`rack-${tile}`);
      return tap('exchange-confirm');
    }
    for (const placed of proposal.tiles) {
      await tap(`rack-${placed.tile}`);
      await tap(`cell-${cellName(placed.cell)}`);
      if (placed.assigned !== null) await tap(`blank-${placed.assigned}`);
    }
    return tap('submit');
  },
};
