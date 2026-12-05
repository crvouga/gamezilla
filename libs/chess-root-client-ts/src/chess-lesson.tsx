import { chessGameShared } from '@libs/chess-game-shared-ts/chess-game';
import {
  type GameLesson,
  practiceBoard,
  turnLessonStep,
} from '@libs/how-to-play-client-ts/lesson';
import { t } from '@lingui/core/macro';
import { ChessGameBoard, chessMoveSquares } from './chess-game-presentation';

const rules = chessGameShared.turnGame.rules;
function guidedMove(step: Parameters<typeof turnLessonStep>[2]) {
  const guide = chessMoveSquares(step.action);
  const board = practiceBoard((props) => (
    <ChessGameBoard
      {...props}
      guide={guide}
      onSelectionChange={(square) => {
        if (!square || !guide) props.onGuide(null);
        else if (square === guide.from)
          props.onGuide(t`Now select ${guide.to} to finish the move.`);
        else
          props.onGuide(
            t`Start with the piece on ${guide.from}. Then move it to ${guide.to}.`
          );
      }}
    />
  ));
  return turnLessonStep(rules, board, step);
}

export const chessLesson: GameLesson = [
  guidedMove({
    before: [],
    action: 'e2e4',
    id: 'advance-a-pawn',
    objective: () => t`Take the centre with a pawn’s opening move.`,
    title: () => t`Advance a pawn`,
    prompt: () =>
      t`Open the centre. Select the white pawn on e2, then select e4.`,
    success: () =>
      t`A pawn can advance two squares on its first move when both are clear.`,
  }),
  guidedMove({
    before: ['e2e4', 'd7d5'],
    action: 'e4d5',
    id: 'capture-diagonally',
    objective: () => t`Capture an opposing pawn on the diagonal.`,
    title: () => t`Capture diagonally`,
    prompt: () =>
      t`Black has moved beside your path. Capture the pawn on d5 with your pawn on e4.`,
    success: () => t`Pawns move straight ahead and capture diagonally.`,
  }),
  guidedMove({
    id: 'develop-a-knight',
    before: ['e2e4', 'e7e5'],
    action: 'g1f3',
    objective: () => t`Jump over pieces to attack the centre.`,
    title: () => t`Develop a knight`,
    prompt: () =>
      t`Knights jump in an L shape. Move the knight on g1 to f3 to attack the pawn on e5.`,
    success: () =>
      t`Your knight jumped over its own pawns and now attacks the centre.`,
  }),
  guidedMove({
    id: 'open-a-diagonal',
    before: ['e2e4', 'e7e5'],
    action: 'f1c4',
    objective: () => t`Bring a bishop into play along a clear diagonal.`,
    title: () => t`Open a diagonal`,
    prompt: () =>
      t`Your e-pawn cleared a path for the bishop. Slide the bishop from f1 to c4.`,
    success: () =>
      t`The bishop followed a diagonal. From c4 it looks all the way to f7.`,
  }),
  guidedMove({
    id: 'castle-your-king',
    before: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6'],
    action: 'e1g1',
    objective: () => t`Move your king to safety with its rook.`,
    title: () => t`Castle your king`,
    prompt: () =>
      t`Your king and rook have a clear path. Move the king two squares from e1 to g1 to castle.`,
    success: () =>
      t`The rook moved to f1 beside the king. Castling moves both pieces in one turn.`,
  }),
  guidedMove({
    id: 'activate-a-rook',
    before: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'e1g1', 'f8c5'],
    action: 'f1e1',
    objective: () => t`Place a rook behind a pawn to defend it.`,
    title: () => t`Activate a rook`,
    prompt: () =>
      t`Rooks travel in straight lines. Slide the rook from f1 to e1 to support your e-pawn.`,
    success: () =>
      t`Your rook defends the pawn along the e-file. Rooks can travel any distance along a clear rank or file.`,
  }),
  guidedMove({
    before: ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6'],
    action: 'h5f7',
    id: 'trap-the-king',
    objective: () => t`Deliver checkmate with two pieces working together.`,
    title: () => t`Trap the king`,
    prompt: () =>
      t`Capture f7 with the queen on h5. Your bishop on c4 protects the queen.`,
    success: () => t`Checkmate. Black's king cannot escape the queen's attack.`,
  }),
];
