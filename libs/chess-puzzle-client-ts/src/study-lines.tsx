import { t } from '@lingui/core/macro';
import { applyUci } from '@pkgs/chess-rules-shared-ts/moves';
import { isSquare } from '@pkgs/chess-rules-shared-ts/squares';
import { parseUci } from '@pkgs/chess-rules-shared-ts/uci';
import type { PracticeLine } from '@pkgs/turn-game-shared-ts/game-presentation';

export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function tactics(): readonly PracticeLine[] {
  return [
    {
      title: t`Royal fork`,
      position: '2q3k1/5ppp/8/3N4/8/8/5PPP/6K1 w - - 0 1',
      actions: ['d5e7', 'g8h8', 'e7c8'],
      explanation: t`The knight checks the king and attacks the queen. The king has to move first.`,
    },
    {
      title: t`Back rank`,
      position: '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1',
      actions: ['e1e8'],
      explanation: t`The pawns block every escape square. The rook covers the entire back rank.`,
    },
    {
      title: t`Open the diagonal`,
      position:
        'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq g3 0 2',
      actions: ['d8h4'],
      explanation: t`Moving both kingside pawns left the diagonal to e1 undefended. The queen delivers mate.`,
    },
    {
      title: t`Remove the guard`,
      position: '4r1k1/5ppp/8/8/8/8/4QPPP/4R1K1 w - - 0 1',
      actions: ['e2e8'],
      explanation: t`Taking the rook with check removes the only defender of the back rank.`,
    },
    {
      title: t`Knight promotion`,
      position: '8/1P1k4/2q5/8/8/8/7K/8 w - - 0 1',
      actions: ['b7b8n', 'd7e8', 'b8c6'],
      explanation: t`Only a knight promotes with check here. After the king moves, the new knight takes the queen on c6.`,
    },
    {
      title: t`Smothered mate`,
      position: '5r1k/6pp/7N/8/2Q5/8/5PPP/6K1 w - - 0 1',
      actions: ['c4g8', 'f8g8', 'h6f7'],
      explanation: t`The queen draws the rook beside its own king. The knight jumps in where no other piece can block the check.`,
    },
  ];
}

export function squares(action: string) {
  const move = parseUci(action);
  if (!move || !isSquare(move.from) || !isSquare(move.to)) return null;
  return { from: move.from, to: move.to };
}

export type StudyMove = {
  readonly fen: string;
  readonly san: string;
  readonly uci: string;
  readonly mate: boolean;
};

export function play(position: string, action: string): StudyMove | null {
  const result = applyUci(position, action);
  if (!result.ok) return null;
  return {
    fen: result.fen,
    san: result.san,
    uci: result.uci,
    mate: result.isCheckmate,
  };
}

export function trace(
  position: string,
  actions: readonly string[]
): StudyMove[] {
  const moves: StudyMove[] = [];
  for (const action of actions) {
    const next = play(moves.at(-1)?.fen ?? position, action);
    if (!next) return [];
    moves.push(next);
  }
  return moves;
}
