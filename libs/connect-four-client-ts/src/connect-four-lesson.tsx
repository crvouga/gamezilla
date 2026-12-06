import { connectFourRules } from '@libs/connect-four-shared-ts/connect-four-rules';
import {
  type GameLesson,
  practiceBoard,
  turnLessonStep,
} from '@libs/how-to-play-client-ts/lesson';
import { t } from '@lingui/core/macro';
import { ConnectFourGameBoard } from './connect-four-presentation';

const board = practiceBoard(ConnectFourGameBoard);
export const connectFourLesson: GameLesson = [
  turnLessonStep(connectFourRules, board, {
    before: [],
    action: '3',
    id: 'drop-a-disc',
    objective: () => t`Use gravity to claim the centre column.`,
    title: () => t`Drop a disc`,
    prompt: () =>
      t`Drop your first red disc in column 4. Tap the column or use the arrow keys and Enter.`,
    success: () => t`The disc fell to the lowest empty space in the column.`,
  }),
  turnLessonStep(connectFourRules, board, {
    before: ['3', '6', '3', '6', '3', '5'],
    action: '3',
    id: 'connect-four',
    objective: () => t`Finish a winning line of four discs.`,
    title: () => t`Connect four`,
    prompt: () =>
      t`Three red discs are stacked in column 4. Drop a fourth to win.`,
    success: () =>
      t`Four in a column wins. Four across or diagonally wins too.`,
  }),
  turnLessonStep(connectFourRules, board, {
    before: ['6', '0', '6', '1', '5', '2'],
    action: '3',
    id: 'block-the-threat',
    objective: () => t`Spot an opponent’s three-in-a-row and block it.`,
    title: () => t`Block the threat`,
    challenge: () =>
      t`Yellow already has three discs in a row on the bottom rank. Drop your disc to stop the win.`,
    prompt: () =>
      t`Drop in column 4 right beside Yellow’s three discs to block their winning line.`,
    success: () =>
      t`Blocked! Always scan for three connected opposing discs before building your own attack.`,
  }),
  turnLessonStep(connectFourRules, board, {
    before: ['0', '1', '1', '2', '3', '2', '2', '3', '5', '3'],
    action: '3',
    id: 'win-on-the-diagonal',
    objective: () => t`Complete a diagonal line of four discs.`,
    title: () => t`Win on the diagonal`,
    challenge: () =>
      t`Look across the diagonals—one drop finishes four red discs in a row right now.`,
    prompt: () =>
      t`Drop in column 4 to complete the rising diagonal from column 1 to column 4.`,
    success: () =>
      t`Four on the diagonal! Watching diagonals catches opponents who only guard vertical stacks.`,
  }),
];
