import type { GameRules } from '@pkgs/turn-game-shared-ts/game-rules';
import type { TurnHarnessGame } from './harness-game';
import { committedProposal, splitDealtPosition } from './played-rules';

export function committingAt(game: TurnHarnessGame, position: string): boolean {
  const commit = game.shared.turnGame.rules.hands?.commit;
  return (
    commit !== undefined &&
    commit.sides(splitDealtPosition(position).position).length > 0
  );
}

export function offered(
  game: TurnHarnessGame,
  played: { readonly rules: GameRules; readonly position: string },
  action: string,
  accepted: () => boolean
): boolean {
  const hands = game.shared.turnGame.rules.hands;
  if (hands === undefined)
    return played.rules.legal(played.position).includes(action);
  const at = splitDealtPosition(played.position);
  const commit = hands.commit;
  const side = commit?.sides(at.position)[0];
  if (commit === undefined || side === undefined) return accepted();
  return (
    'commitment' in
    commit.accept(at.position, side, hands.hand(at.hidden, side), action)
  );
}

export function seat(
  game: TurnHarnessGame,
  position: string
): { readonly position: string; readonly hand: string | null } {
  const hands = game.shared.turnGame.rules.hands;
  if (hands === undefined) return { position, hand: null };
  const at = splitDealtPosition(position);
  const side = hands.commit?.sides(at.position)[0] ?? at.turn;
  return { position: at.position, hand: hands.hand(at.hidden, side) };
}

function allCommitted(commitments: readonly (string | null)[]): string | null {
  const settled: string[] = [];
  for (const commitment of commitments) {
    if (commitment === null) return null;
    settled.push(commitment);
  }
  return committedProposal(settled);
}

export function seatsProposal(
  game: TurnHarnessGame,
  position: string,
  choose: (position: string, hand: string | null) => string | null
): string | null {
  const hands = game.shared.turnGame.rules.hands;
  if (hands === undefined) return choose(position, null);
  const at = splitDealtPosition(position);
  const committing = hands.commit?.sides(at.position) ?? [];
  if (committing.length === 0)
    return choose(at.position, hands.hand(at.hidden, at.turn));
  return allCommitted(
    committing.map((side) => choose(at.position, hands.hand(at.hidden, side)))
  );
}
