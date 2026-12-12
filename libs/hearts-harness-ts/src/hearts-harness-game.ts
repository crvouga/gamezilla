import type { HarnessGame } from '@libs/game-session-harness-ts/harness-game';
import { assertHarnessGame } from '@libs/game-session-harness-ts/harness-game';
import { heartsGameClient } from '@libs/hearts-client-ts/hearts-game-client';
import { HEARTS_ACTIONS } from './hearts-actions';
import { heartsCueExamples } from './hearts-cue-examples';
import { HEARTS_PLAYABLE } from './hearts-playable';

export const HEARTS_HARNESS_GAME: HarnessGame = assertHarnessGame({
  ...HEARTS_PLAYABLE,
  client: heartsGameClient,
  configurationChoices: ['single', 'spot'],
  actions: HEARTS_ACTIONS,
  cueExamples: heartsCueExamples(),
});
