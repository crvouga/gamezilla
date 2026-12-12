import { battleshipCues } from '@libs/battleship-shared-ts/battleship-cues';
import { BATTLESHIP_REASON } from '@libs/battleship-shared-ts/battleship-position';
import type { GameClientPresentation } from '@libs/game-menu-client-ts/game-client';
import { t } from '@lingui/core/macro';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { sideName } from './battleship-copy';
import { battleshipFrame } from './battleship-frame';

const BattleshipBoard = deferredComponent(
  () => import('./battleship-board'),
  'BattleshipBoard'
);
const BattleshipSetupBoard = deferredComponent(
  () => import('./battleship-setup-board'),
  'BattleshipSetupBoard'
);

export const battleshipPresentation: GameClientPresentation = {
  canFlip: false,
  cues: battleshipCues,
  name: () => t`Battleship`,
  ruleReminder: () =>
    t`A hit marks one square. Find every square to sink the ship.`,
  goal: () => t`Hide your fleet, then sink every ship of theirs first.`,
  Board: BattleshipBoard,
  SetupBoard: BattleshipSetupBoard,
  sideLabel: sideName,
  frame: battleshipFrame,
  endingDescription: (reason) => {
    const descriptions: Readonly<Record<string, string>> = {
      [BATTLESHIP_REASON]: t`Sank the whole fleet.`,
    };
    return descriptions[reason];
  },
  timeoutDrawDescription: (side) => {
    const flagged = sideName(side);
    return t`${flagged} ran out of time, but the other side cannot win.`;
  },
  endingLabel: (reason) =>
    reason === BATTLESHIP_REASON ? t`fleet sunk` : reason,
};
