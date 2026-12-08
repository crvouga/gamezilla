import {
  assertHarnessGame,
  sameCuesEveryMove,
} from '@libs/game-session-harness-ts/harness-game';
import {
  quoridorGameClient,
  quoridorHillGameClient,
} from '@libs/quoridor-client-ts/quoridor-game-client';
import { QUORIDOR_ACTIONS } from './quoridor-actions';
import {
  establishQuoridorBotVictory,
  playQuoridorBot,
} from './quoridor-bot-actions';
import {
  movePracticePawn,
  openFirstPracticeLesson,
} from './quoridor-lesson-actions';
import { QUORIDOR_MODEL_ACTIONS } from './quoridor-model';
import { QUORIDOR_HILL_PLAYABLE, QUORIDOR_PLAYABLE } from './quoridor-playable';
import { readQuoridorRecord } from './quoridor-record-reading';

export const QUORIDOR_HARNESS_GAME = assertHarnessGame({
  ...QUORIDOR_PLAYABLE,
  client: quoridorGameClient,
  actions: [
    ...QUORIDOR_ACTIONS,
    ...QUORIDOR_MODEL_ACTIONS,
    movePracticePawn,
    openFirstPracticeLesson,
    establishQuoridorBotVictory,
    playQuoridorBot,
  ],
  readRecord: readQuoridorRecord,
  cueExamples: sameCuesEveryMove(QUORIDOR_PLAYABLE.fixtures.firstSideVictory, [
    'move',
  ]),
});

export const QUORIDOR_HILL_HARNESS_GAME = assertHarnessGame({
  ...QUORIDOR_HILL_PLAYABLE,
  client: quoridorHillGameClient,
  actions: QUORIDOR_ACTIONS,
  readRecord: readQuoridorRecord,
  cueExamples: sameCuesEveryMove(
    QUORIDOR_HILL_PLAYABLE.fixtures.firstSideVictory,
    ['move']
  ),
});
