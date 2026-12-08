import { chessGameShared } from '@libs/chess-game-shared-ts/chess-game';
import {
  type GameLesson,
  practiceBoard,
  turnLessonSequence,
  turnLessonStep,
} from '@libs/how-to-play-client-ts/lesson';
import { t } from '@lingui/core/macro';
import { ChessGameBoard, chessMoveSquares } from './chess-game-presentation';

const rules = chessGameShared.turnGame.rules;

function squareFocusPrompt(
  action: string,
  fallback: () => string
): (square: string) => string {
  const guide = chessMoveSquares(action);
  return (square: string) => {
    if (!guide) return fallback();
    return square === guide.from
      ? t`Now select ${guide.to} to finish the move.`
      : t`Start with the piece on ${guide.from}. Then move it to ${guide.to}.`;
  };
}

function guidedMove(step: Parameters<typeof turnLessonStep>[2]) {
  const guide = chessMoveSquares(step.action);
  const board = practiceBoard((props) => (
    <ChessGameBoard
      {...props}
      guide={props.showGuide ? guide : null}
      classroom
      onSelectionChange={props.onGuide}
    />
  ));
  return turnLessonStep(rules, board, {
    ...step,
    focusPrompt: squareFocusPrompt(step.action, step.prompt),
  });
}

function guidedSequence(step: Parameters<typeof turnLessonSequence>[2]) {
  const guides = step.turns.map((turn) => chessMoveSquares(turn.action));
  const board = practiceBoard((props) => (
    <ChessGameBoard
      {...props}
      guide={props.showGuide ? (guides[props.moveCount] ?? null) : null}
      classroom
      onSelectionChange={props.onGuide}
    />
  ));
  return turnLessonSequence(rules, board, {
    ...step,
    focusPrompt: (square, _position, moveCount) => {
      const turn = step.turns[moveCount];
      if (!turn) return step.prompt();
      return squareFocusPrompt(turn.action, turn.prompt ?? step.prompt)(square);
    },
  });
}

export const chessLesson: GameLesson = [
  guidedMove({
    before: [],
    action: 'e2e4',
    id: 'advance-a-pawn',
    objective: () => t`Take the centre with a pawn’s opening move.`,
    title: () => t`Advance a pawn`,
    explanation: () =>
      t`Pawns move straight forward one square at a time, except on their first move when they may advance one or two squares if both are empty. Claiming central squares early opens lines for your other pieces.`,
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
    explanation: () =>
      t`Unlike every other chess piece, pawns capture differently from how they move: they advance straight forward but capture one square diagonally ahead.`,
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
    explanation: () =>
      t`Knights move in an L shape—two squares in one direction and one square sideways—and are the only pieces that can leap over other pieces in their path.`,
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
    explanation: () =>
      t`Bishops glide any number of empty squares diagonally and stay on the same square colour for the entire game.`,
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
    explanation: () =>
      t`When neither your king nor rook has moved and the squares between them are clear and not under attack, castling tucks your king safely to the side and brings your rook into the centre in one turn.`,
    prompt: () =>
      t`Your king and rook have a clear path. Move the king two squares from e1 to g1 to castle.`,
    mistakePrompt: (action) =>
      action === 'e1f1'
        ? t`Try again. Move the king two squares to g1 so the rook jumps over to f1 too.`
        : null,
    success: () =>
      t`The rook moved to f1 beside the king. Castling moves both pieces in one turn.`,
  }),
  guidedMove({
    id: 'activate-a-rook',
    before: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'e1g1', 'f8c5'],
    action: 'f1e1',
    objective: () => t`Place a rook behind a pawn to defend it.`,
    title: () => t`Activate a rook`,
    explanation: () =>
      t`Rooks move any distance horizontally or vertically along unobstructed ranks and files, making them strongest on open or central files.`,
    prompt: () =>
      t`Rooks travel in straight lines. Slide the rook from f1 to e1 to support your e-pawn.`,
    success: () =>
      t`Your rook defends the pawn along the e-file. Rooks can travel any distance along a clear rank or file.`,
  }),
  guidedMove({
    id: 'escape-check',
    before: ['e2e4', 'e7e5', 'f2f4', 'd8h4'],
    action: 'g2g3',
    objective: () => t`Block a check when your king is attacked.`,
    title: () => t`Escape check`,
    explanation: () =>
      t`Whenever your king is in check, your very next move must remove the threat—by moving the king to a safe square, capturing the checking piece, or blocking the line of attack.`,
    prompt: () =>
      t`Black’s queen is checking your king on e1. Push your pawn from g2 to g3 to block the check and attack the queen.`,
    mistakePrompt: (action) =>
      action === 'e1e2'
        ? t`Try again. Moving the king leaves it exposed—block the diagonal with the g2 pawn instead.`
        : null,
    success: () =>
      t`Check answered. Whenever your king is in check, you must block the attack, capture the attacker, or move the king to safety.`,
  }),
  guidedMove({
    before: ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6'],
    action: 'h5f7',
    id: 'trap-the-king',
    objective: () => t`Deliver checkmate with two pieces working together.`,
    title: () => t`Trap the king`,
    explanation: () =>
      t`Checkmate ends the game immediately when the opposing king is in check and cannot move away, block the attack, or capture the attacker because another piece protects it.`,
    challenge: () =>
      t`Black’s king is vulnerable on f7. Find checkmate in one move.`,
    prompt: () =>
      t`Capture f7 with the queen on h5. Your bishop on c4 protects the queen.`,
    success: () => t`Checkmate. Black's king cannot escape the queen's attack.`,
  }),
  guidedSequence({
    id: 'fork-two-pieces',
    before: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'f3g5', 'd7d6'],
    objective: () => t`Attack two valuable pieces at once with a knight fork.`,
    title: () => t`Fork two pieces`,
    explanation: () =>
      t`A fork uses a single move to threaten two opposing targets at the same time. Because the opponent can only rescue one piece on their turn, you win the other.`,
    challenge: () =>
      t`Spot the knight capture that attacks Black’s queen and rook at the same time.`,
    prompt: () =>
      t`Capture f7 with the knight on g5. Your bishop on c4 protects the knight while it forks the queen and rook.`,
    turns: [
      {
        action: 'g5f7',
        reply: 'd8f6',
      },
      {
        action: 'f7h8',
        prompt: () =>
          t`Black rescued the queen and left the rook behind. Capture the rook on h8 with your knight.`,
      },
    ],
    success: () =>
      t`You won the rook. A fork attacks two targets at once so the opponent can only save one.`,
  }),
  guidedMove({
    id: 'capture-en-passant',
    before: ['e2e4', 'a7a6', 'e4e5', 'd7d5'],
    action: 'e5d6',
    objective: () => t`Capture a pawn that just jumped two squares past yours.`,
    title: () => t`Capture en passant`,
    explanation: () =>
      t`When an opposing pawn advances two squares from its starting rank and lands beside your pawn, you may capture it on the very next turn as if it had only stepped one square.`,
    challenge: () =>
      t`Black just pushed the d-pawn two squares past your pawn on e5. Capture it en passant.`,
    prompt: () =>
      t`Move your pawn from e5 diagonally to the empty square d6 to capture the d5 pawn en passant.`,
    mistakePrompt: (action) =>
      action === 'e5e6'
        ? t`Try again. To capture en passant, move diagonally to d6 right behind the pawn that just jumped past you.`
        : null,
    success: () =>
      t`En passant captured! You can only make this special pawn capture on the very next turn.`,
  }),
];
