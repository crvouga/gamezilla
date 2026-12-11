import { t } from '@lingui/core/macro';
import type { ChessVerdict } from '@pkgs/chess-rules-shared-ts/game-review';
import type { MoveFact } from '@pkgs/chess-rules-shared-ts/move-facts';
import { isRegretted } from '@pkgs/turn-game-shared-ts/game-coach';

type PieceSymbol = Extract<MoveFact, { kind: 'sacrifices' }>['piece'];

export function pieceName(piece: PieceSymbol): string {
  const names: Readonly<Record<PieceSymbol, string>> = {
    p: t`pawn`,
    n: t`knight`,
    b: t`bishop`,
    r: t`rook`,
    q: t`queen`,
    k: t`king`,
  };
  return names[piece];
}

function pick(seed: number, lines: readonly string[]): string {
  return lines[seed % lines.length] ?? '';
}

function targetNames(
  fact: Extract<MoveFact, { kind: 'forks' | 'missed fork' }>
): string {
  const [first, second] = fact.targets.map((target) => pieceName(target.piece));
  if (first === undefined || second === undefined) return t`two pieces`;
  return first === second
    ? t`two ${first}s`
    : t`the ${first} and the ${second}`;
}

function faultLine(fact: MoveFact): string | null {
  switch (fact.kind) {
    case 'missed mate':
      return fact.moves === 1
        ? t`There was checkmate in one here.`
        : t`There was a forced checkmate in ${fact.moves} here.`;
    case 'allowed mate':
      return fact.moves === 1
        ? t`This walks into checkmate next move.`
        : t`This allows a forced checkmate in ${fact.moves}.`;
    case 'missed capture':
      return fact.unguarded
        ? t`The ${pieceName(fact.piece)} on ${fact.square} was free to take.`
        : t`The ${pieceName(fact.piece)} on ${fact.square} could be won for a smaller piece.`;
    case 'loses piece':
      return fact.unguarded
        ? t`This leaves the ${pieceName(fact.piece)} on ${fact.square} undefended.`
        : t`The ${pieceName(fact.piece)} on ${fact.square} can now be won by a smaller piece.`;
    case 'missed fork':
      return t`A knight fork on ${fact.square} would have hit ${targetNames(fact)}.`;
    default:
      return null;
  }
}

function gainLine(fact: MoveFact): string | null {
  switch (fact.kind) {
    case 'mates':
      return t`Checkmate! A clean finish.`;
    case 'promotes':
      return t`The pawn promotes. That changes everything.`;
    case 'forks':
      return t`A fork! The knight attacks ${targetNames(fact)} at once.`;
    case 'wins piece':
      return fact.unguarded
        ? t`That wins the ${pieceName(fact.piece)} for free.`
        : t`That wins the ${pieceName(fact.piece)} for a smaller piece.`;
    default:
      return null;
  }
}

function ideaLine(fact: MoveFact): string | null {
  switch (fact.kind) {
    case 'castles':
      return t`Castled. The king is safe and the rook joins the game.`;
    case 'checks':
      return t`Check, and the king has to answer it.`;
    case 'trades':
      return t`That takes the ${pieceName(fact.piece)} off the board.`;
    case 'develops':
      return t`The ${pieceName(fact.piece)} comes into the game.`;
    case 'centre':
      return t`That stakes a claim in the center.`;
    default:
      return null;
  }
}

function firstLine(
  facts: readonly MoveFact[],
  tell: (fact: MoveFact) => string | null
): string | null {
  for (const fact of facts) {
    const line = tell(fact);
    if (line !== null) return line;
  }
  return null;
}

function swingLine(verdict: ChessVerdict): string | null {
  const { shareBefore, shareAfter } = verdict;
  if (shareBefore >= 0.65 && shareAfter < 0.45)
    return t`That lets a winning position slip away.`;
  if (shareBefore >= 0.65) return t`That gives back part of the advantage.`;
  if (shareBefore >= 0.45 && shareAfter < 0.35)
    return t`That turns an even game into a difficult one.`;
  return null;
}

function plainRegret(verdict: ChessVerdict, seed: number): string {
  if (verdict.grade === 'miss')
    return t`The last move was a mistake, and this lets it go.`;
  if (verdict.grade === 'inaccuracy')
    return pick(seed, [
      t`Playable, but the position offered more.`,
      t`Close, but a little passive.`,
      t`Not bad, just not the most precise.`,
    ]);
  return pick(seed, [
    t`This makes the game harder than it needed to be.`,
    t`This hands over the initiative.`,
  ]);
}

function betterLine(verdict: ChessVerdict, seed: number): string | null {
  if (verdict.better === null) return null;
  const move = verdict.better.san;
  return pick(seed, [
    t`${move} was stronger.`,
    t`The move was ${move}.`,
    t`${move} was the one to find.`,
  ]);
}

function cost(verdict: ChessVerdict, seed: number): string {
  return (
    firstLine(verdict.faults, faultLine) ??
    swingLine(verdict) ??
    plainRegret(verdict, seed)
  );
}

function regret(verdict: ChessVerdict, seed: number): string {
  const what = cost(verdict, seed);
  const better = betterLine(verdict, seed);
  return better === null ? what : `${what} ${better}`;
}

function plainPraise(grade: ChessVerdict['grade'], seed: number): string {
  if (grade === 'good')
    return pick(seed, [
      t`A good, solid move.`,
      t`Sensible. Nothing to worry about.`,
      t`That does the job.`,
    ]);
  if (grade === 'excellent')
    return pick(seed, [
      t`A strong move.`,
      t`Very good. Everything stays under control.`,
      t`Nicely done. That improves the position.`,
    ]);
  return pick(seed, [
    t`That's the best move here.`,
    t`Exactly right.`,
    t`I'd have played the same.`,
  ]);
}

function bookLine(verdict: ChessVerdict, seed: number): string {
  if (verdict.opening !== null) return t`This is the ${verdict.opening}.`;
  return pick(seed, [
    t`A well-known opening move.`,
    t`Straight out of the book.`,
    t`Good opening play.`,
  ]);
}

function praise(verdict: ChessVerdict, seed: number): string {
  const gain = firstLine(verdict.merits, gainLine);
  const idea =
    gain ??
    firstLine(verdict.merits, ideaLine) ??
    plainPraise(verdict.grade, seed);
  if (verdict.grade !== 'great') return idea;
  return gain ?? t`Great move. Nothing else was nearly as good.`;
}

function sacrificeLine(verdict: ChessVerdict): string {
  for (const fact of verdict.merits)
    if (fact.kind === 'sacrifices')
      return t`Brilliant! Giving up the ${pieceName(fact.piece)} pays off.`;
  return t`Brilliant! A very hard move to see.`;
}

export function chessComment(verdict: ChessVerdict, seed: number): string {
  if (isRegretted(verdict.grade)) return regret(verdict, seed);
  if (verdict.grade === 'brilliant') return sacrificeLine(verdict);
  if (verdict.grade === 'forced') return t`The only legal move.`;
  if (verdict.grade === 'book') return bookLine(verdict, seed);
  return praise(verdict, seed);
}

export function chessGift(verdict: ChessVerdict, seed: number): string {
  return t`Your opponent slipped. ${cost(verdict, seed)}`;
}

export function chessGain(merits: readonly MoveFact[]): string | null {
  return firstLine(merits, gainLine);
}

export function chessIdea(merits: readonly MoveFact[]): string | null {
  return firstLine(merits, ideaLine);
}
