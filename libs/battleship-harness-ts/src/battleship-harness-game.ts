import { battleshipGameClient } from '@libs/battleship-client-ts/battleship-game-client';
import type { TurnHarnessGame } from '@libs/game-session-harness-ts/harness-game';
import { assertHarnessGame } from '@libs/game-session-harness-ts/harness-game';
import { BATTLESHIP_ACTIONS } from './battleship-actions';
import { BATTLESHIP_BOT_ACTIONS } from './battleship-bots';
import { BLUE_VICTORY_LABELS } from './battleship-fixtures';
import { BATTLESHIP_PLAYABLE } from './battleship-playable';
import { readBattleshipRecord } from './battleship-record-reading';

const SHOT_CUES = {
  hit: ['shot-fired', 'hit'],
  miss: ['shot-fired', 'miss'],
  sunk: ['shot-fired', 'sunk'],
} as const;

const outcomeOfLabel = (label: string): keyof typeof SHOT_CUES =>
  label.endsWith(' sunk') ? 'sunk' : label.endsWith(' miss') ? 'miss' : 'hit';

export const BATTLESHIP_HARNESS_GAME: TurnHarnessGame = assertHarnessGame({
  ...BATTLESHIP_PLAYABLE,
  client: battleshipGameClient,
  configurationChoices: ['streak', 'powers-on'],
  actions: [...BATTLESHIP_ACTIONS, ...BATTLESHIP_BOT_ACTIONS],
  readRecord: readBattleshipRecord,
  cueExamples: BLUE_VICTORY_LABELS.map(
    (label) => SHOT_CUES[outcomeOfLabel(label)]
  ),
});
