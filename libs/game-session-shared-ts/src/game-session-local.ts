import type { GameCommandContext } from '@libs/spaces-shared-ts/game';
import type { Message } from '@pkgs/message-shared-ts/message';
import type { RoomState } from '@pkgs/room-root-shared-ts/types';
import type { GameSide, TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import type { GameSessionChoice } from './game-session-choice';
import {
  ChangeLocalGameSession,
  PlayGameSessionBot,
} from './game-session-commands';
import { gameSessionHand, gameSessionHandsRules } from './game-session-hands';
import { gameSessionBots } from './game-session-position';
import { creatorAloneInGameSession } from './game-session-solo';
import type { GameSession } from './game-session-state';
import { GameSessionsAttr } from './game-session-state';

export function soloGameSession(
  game: GameSession | null,
  rules: TurnGames
): boolean {
  return (
    game === null ||
    (rules.forPosition(game.fen).setup === undefined &&
      creatorAloneInGameSession(game))
  );
}

export function localGameSessionChoiceAllowed(
  game: GameSession | null,
  choice: GameSessionChoice,
  rules: TurnGames
): boolean {
  return soloGameSession(game, rules) && choice.operation !== 'invite';
}

function withDealDraws(
  state: RoomState,
  payload: Message,
  random: GameCommandContext['random'],
  rules: TurnGames
): Message {
  if (!ChangeLocalGameSession.is(payload)) return payload;
  const { choice } = payload.payload;
  const game = GameSessionsAttr.from(state).current;
  if (choice.operation !== 'start' || game?.status !== 'configuring')
    return payload;
  const hands = gameSessionHandsRules(game, rules);
  if (hands === undefined || payload.payload.draws !== undefined)
    return payload;
  const draws: number[] = [];
  hands.deal(game.fen, () => {
    const draw = random();
    draws.push(draw);
    return draw;
  });
  return ChangeLocalGameSession({ ...payload.payload, draws });
}

function botTurnMove(
  state: RoomState,
  game: GameSession,
  side: GameSide,
  turn: {
    readonly rules: TurnGames;
    readonly random: GameCommandContext['random'];
  }
): string | null {
  const { rules, random } = turn;
  if (game.standIns.includes(side)) return null;
  const hands = gameSessionHandsRules(game, rules);
  const hand = hands === undefined ? null : gameSessionHand(state, game, side);
  if (hands !== undefined && hand === null) return null;
  const move =
    gameSessionBots(game, rules).choose?.(
      game.fen,
      game.difficulty[side],
      random,
      hand
    ) ?? null;
  if (move === null) throw new Error('active bot game has no legal move');
  return move;
}

export function prepareLocalGameSessionCommand(
  state: RoomState,
  payload: Message,
  turn: { at: number; random: GameCommandContext['random'] },
  rules: TurnGames
): Message {
  const { at, random } = turn;
  if (!PlayGameSessionBot.is(payload) || 'move' in payload.payload)
    return withDealDraws(state, payload, random, rules);
  const game = GameSessionsAttr.from(state).current;
  if (
    game?.status !== 'active' ||
    game.moves.length !== payload.payload.ply ||
    game.id !== payload.payload.gameId
  )
    return payload;
  const move = botTurnMove(state, game, payload.payload.side, {
    rules,
    random,
  });
  if (move === null) return payload;
  return PlayGameSessionBot({ ...payload.payload, at, move });
}
