import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import type { GameSessionChoice } from './game-session-choice';
import { configureGameSession } from './game-session-configuration';
import { soloGameSession } from './game-session-local';
import { gameSessionBots } from './game-session-position';
import type { GameSession } from './game-session-state';

const PERSON_ONLY_OPERATIONS: readonly string[] = [
  'claim',
  'release',
  'invite',
  'accept',
  'decline',
  'revoke',
  'local',
  'open',
  'close',
  'take',
];

function modeRefusal(
  game: GameSession,
  choice: GameSessionChoice
): string | undefined {
  if (game.mode === 'vs-human' && choice.operation === 'difficulty')
    return 'choose Play Bots to play against a bot';
  if (
    game.mode === 'vs-bot' &&
    PERSON_ONLY_OPERATIONS.includes(choice.operation)
  )
    return 'choose Play Friend to play with another person';
  return undefined;
}

function optionRefusal(
  game: GameSession,
  choice: GameSessionChoice,
  rules: TurnGames,
  gameId: string
): string | undefined {
  if (
    choice.operation === 'difficulty' &&
    !gameSessionBots(game, rules).difficulties.includes(choice.difficulty)
  )
    return 'difficulty not offered';
  if (
    choice.operation === 'clock' &&
    rules.turnsForPosition(game.fen) === undefined
  )
    return 'choose the game score instead of a turn clock';
  if (
    choice.operation === 'local' &&
    rules.capability(gameId, 'vs-human')?.localPlayers !== true
  )
    return 'this game does not offer two players on one device';
  return undefined;
}

export function configuredGameSession(
  game: GameSession,
  choice: GameSessionChoice,
  actor: string,
  rules: TurnGames
): { readonly game: GameSession; readonly reason: string } {
  const definition = rules.forPosition(game.fen);
  const refusal =
    modeRefusal(game, choice) ??
    optionRefusal(game, choice, rules, definition.id);
  if (refusal !== undefined) return { game, reason: refusal };
  if (choice.operation === 'rules') {
    const position = definition.configuration?.apply(game.fen, choice.choice);
    return position == null
      ? { game, reason: 'invalid game options; choose an offered value' }
      : {
          game: {
            ...game,
            fen: position,
            ready: [],
            revision: game.revision + 1,
          },
          reason: '',
        };
  }
  const configured = configureGameSession(game, choice, actor);
  if (
    [configured.white, configured.black].some(
      (side) => side.kind === 'local'
    ) &&
    !soloGameSession(configured, rules)
  )
    return {
      game,
      reason:
        'replace the player on this device before inviting another person',
    };
  return { game: configured, reason: '' };
}
