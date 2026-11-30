import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import type { GameSessionChoice } from './game-session-choice';
import { type GameSession, gameSessionPersonSide } from './game-session-state';

export function gameSessionChoiceWaits(
  game: GameSession | null,
  choice: Pick<GameSessionChoice, 'operation'>,
  rules: TurnGames,
  actor: string
): boolean {
  return (
    choice.operation === 'move' &&
    game !== null &&
    game.status === 'active' &&
    gameSessionPersonSide(game, actor) !== null &&
    (rules.forPosition(game.fen).setup !== undefined ||
      rules.turnsForPosition(game.fen)?.hands !== undefined) &&
    game.sides.some((side) => game[side].kind === 'bot')
  );
}
