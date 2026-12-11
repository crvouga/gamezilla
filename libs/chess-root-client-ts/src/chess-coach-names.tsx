import { t } from '@lingui/core/macro';
import type { MoveFact } from '@pkgs/chess-coach-shared-ts/move-facts';
import type { CoachRemark } from '@pkgs/turn-game-shared-ts/game-coach';

export type PieceSymbol = Extract<MoveFact, { kind: 'sacrifices' }>['piece'];
export type Lines = CoachRemark['lines'];
export type Fork = Extract<MoveFact, { kind: 'forks' | 'missed fork' }>;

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

export function forkedNames(fork: Pick<Fork, 'targets'>): string {
  const [first, second] = fork.targets.map((target) => pieceName(target.piece));
  if (first === undefined || second === undefined) return t`two pieces`;
  return first === second
    ? t`two ${first}s`
    : t`the ${first} and the ${second}`;
}

export function firstTold<Told>(
  facts: readonly MoveFact[],
  tell: (fact: MoveFact) => Told | null
): Told | null {
  for (const fact of facts) {
    const told = tell(fact);
    if (told !== null) return told;
  }
  return null;
}

export class Phrasebook {
  private readonly used = new Map<string, number>();

  say(topic: string, lines: Lines): string {
    const times = this.used.get(topic) ?? 0;
    this.used.set(topic, times + 1);
    return lines[times % lines.length] ?? '';
  }
}
