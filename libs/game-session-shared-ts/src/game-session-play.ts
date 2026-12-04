import {
  pendingCommitments,
  type TurnGames,
} from '@pkgs/turn-game-shared-ts/game-rules';
import type { GameSessionChoice } from './game-session-choice';
import { gameSessionOutcome } from './game-session-outcome';
import {
  assertGameSessionPosition,
  rememberGameSessionPosition,
} from './game-session-position';
import type { GameSession, GameSessionSide } from './game-session-state';
import {
  gameSessionCommitting,
  gameSessionPersonSide,
  gameSessionRemaining,
  gameSessionTimeLeft,
  otherGameSessionSide,
} from './game-session-state';

export function finishGameSession(
  game: GameSession,
  outcome: GameSession['outcome'],
  now: number,
  reason = ''
): GameSession {
  return {
    ...game,
    status: outcome === 'cancelled' ? 'cancelled' : 'completed',
    outcome,
    outcomeReason: reason,
    drawAcceptedBy: [],
    endedAt: Math.floor(now),
    drawOfferedBy: '',
    declinedOffers: [],
    awaiting: [],
    committed: [],
    standIns: [],
    remaining: gameSessionRemaining(game, now),
    ready: outcome === 'cancelled' ? [] : game.ready,
    white:
      game.white.kind === 'invitation'
        ? { kind: 'open', person: '' }
        : game.white,
    red:
      game.red.kind === 'invitation' ? { kind: 'open', person: '' } : game.red,
    blue:
      game.blue.kind === 'invitation'
        ? { kind: 'open', person: '' }
        : game.blue,
    black:
      game.black.kind === 'invitation'
        ? { kind: 'open', person: '' }
        : game.black,
  };
}

export function gameSessionWinOrDraw(
  game: GameSession,
  winner: GameSessionSide,
  reason: 'resignation' | 'time' | 'away',
  rules: TurnGames
): GameSession['outcome'] {
  if (rules.turnsForPosition(game.fen)?.canWin(game.fen, winner) === false)
    return 'draw';
  if (reason === 'away')
    return winner === 'white'
      ? 'white wins because black stayed away'
      : 'black wins because white stayed away';
  return reason === 'time'
    ? `${winner} wins on time`
    : `${winner} wins by resignation`;
}

export function expireGameSession(
  game: GameSession,
  now: number,
  rules: TurnGames
): GameSession {
  if (
    game.status !== 'active' ||
    game.minutes === 0 ||
    gameSessionCommitting(game) ||
    gameSessionTimeLeft(game, game.turn, now) > 0
  )
    return game;
  return game.sides.length > 2
    ? finishGameSession(game, 'draw', now, 'timeout')
    : finishGameSession(
        game,
        gameSessionWinOrDraw(
          game,
          otherGameSessionSide(game.turn),
          'time',
          rules
        ),
        now
      );
}

function openedCommitments(game: GameSession, rules: TurnGames): GameSession {
  const turns = rules.turnsForPosition(game.fen);
  return {
    ...game,
    awaiting:
      turns === undefined ? [] : [...pendingCommitments(turns, game.fen, [])],
    committed: [],
  };
}

export function playGameSessionMove(
  game: GameSession,
  uci: string,
  now: number,
  rules: TurnGames
): GameSession | null {
  if (game.status !== 'active') return null;
  const turns = rules.turnsForPosition(game.fen);
  if (turns === undefined) return null;
  assertGameSessionPosition(game, rules);
  const move = turns.play(
    game.fen,
    uci,
    '',
    game.moves.map((m) => m.uci)
  );
  if (move === null) return null;
  rememberGameSessionPosition(
    { fen: move.position, moves: [...game.moves, { uci, san: move.label }] },
    turns
  );
  const resolution = game.committed.length > 0;
  const moved = openedCommitments(
    {
      ...game,
      fen: move.position,
      turn: move.turn,
      moves: [...game.moves, { uci, san: move.label }],
      drawOfferedBy: '',
      drawAcceptedBy: [],
      declinedOffers: resolution
        ? game.declinedOffers
        : game.declinedOffers.filter(
            (person) => person !== game[game.turn].person
          ),
      turnStartedAt: Math.floor(now),
      remaining: resolution
        ? game.remaining
        : {
            ...game.remaining,
            [game.turn]:
              game.minutes === 0
                ? 0
                : gameSessionTimeLeft(game, game.turn, now) +
                  game.increment * 1000,
          },
    },
    rules
  );
  if (move.winner === null) return moved;
  return finishGameSession(
    moved,
    gameSessionOutcome(move.winner, String(move.reason), game.sides),
    now
  );
}

function startGameSession(
  game: GameSession,
  now: number,
  rules: TurnGames
): GameSession {
  if (game.status === 'active') return game;
  const minutesInMs = game.minutes * 60_000;
  return openedCommitments(
    {
      ...game,
      status: 'active',
      startedAt: Math.floor(now),
      turnStartedAt: Math.floor(now),
      remaining: {
        white: minutesInMs,
        black: minutesInMs,
        red: minutesInMs,
        blue: minutesInMs,
      },
    },
    rules
  );
}

function resignGameSession(
  game: GameSession,
  actor: string,
  now: number,
  rules: TurnGames
): GameSession {
  const side = gameSessionPersonSide(game, actor);
  if (side === null) return game;
  if (game.sides.length > 2)
    return finishGameSession(game, 'draw', now, 'participant withdrew');
  return finishGameSession(
    game,
    gameSessionWinOrDraw(
      game,
      otherGameSessionSide(side),
      'resignation',
      rules
    ),
    now
  );
}

function claimGameSessionWin(
  game: GameSession,
  actor: string,
  now: number,
  rules: TurnGames
): GameSession {
  if (game.sides.length > 2)
    return finishGameSession(game, 'draw', now, 'participant withdrew');
  const side = gameSessionPersonSide(game, actor);
  if (side === null) return game;
  return finishGameSession(
    game,
    gameSessionWinOrDraw(game, side, 'away', rules),
    now
  );
}

function reclaimStandIn(game: GameSession, actor: string): GameSession {
  const side = gameSessionPersonSide(game, actor);
  return { ...game, standIns: game.standIns.filter((s) => s !== side) };
}

function playDrawChoice(
  game: GameSession,
  choice: GameSessionChoice,
  actor: string,
  now: number
): GameSession {
  switch (choice.operation) {
    case 'offer':
      return { ...game, drawOfferedBy: actor, drawAcceptedBy: [actor] };
    case 'agree': {
      const accepted = [
        ...new Set([game.drawOfferedBy, ...game.drawAcceptedBy, actor]),
      ];
      return game.sides.every((side) => accepted.includes(game[side].person))
        ? finishGameSession(game, 'draw', now, 'agreement')
        : { ...game, drawAcceptedBy: accepted };
    }
    case 'reject':
      return {
        ...game,
        drawOfferedBy: '',
        drawAcceptedBy: [],
        declinedOffers: [...game.declinedOffers, game.drawOfferedBy],
      };
    default:
      return game;
  }
}

export function playGameSessionChoice(
  game: GameSession,
  choice: GameSessionChoice,
  decision: { actor: string; now: number },
  rules: TurnGames
): GameSession | null {
  const { actor, now } = decision;
  switch (choice.operation) {
    case 'start':
      return startGameSession(game, now, rules);
    case 'cancel':
      return finishGameSession(game, 'cancelled', now);
    case 'resign':
      return resignGameSession(game, actor, now, rules);
    case 'claimWin':
      return claimGameSessionWin(game, actor, now, rules);
    case 'move':
      return playGameSessionMove(game, choice.uci, now, rules);
    case 'reclaim':
      return reclaimStandIn(game, actor);
    default:
      return playDrawChoice(game, choice, actor, now);
  }
}
