import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import type {
  GameSessionChoice,
  GameSessionOperation,
} from './game-session-choice';
import type {
  GameSession,
  GameSessionParticipant,
  GameSessionSide,
} from './game-session-state';
import {
  CLOSED_GAME_SESSION_SIDE,
  gameSessionPersonSide,
  LOCAL_GAME_SESSION_SIDE,
  newGameSession,
  OPEN_GAME_SESSION_SIDE,
  rotatedGameSessionSide,
} from './game-session-state';

export function replaceGameSessionSide(
  game: GameSession,
  side: GameSessionSide,
  participant: GameSessionParticipant
): GameSession {
  if (
    game[side].kind === participant.kind &&
    game[side].person === participant.person
  )
    return game;
  return {
    ...game,
    [side]: participant,
    ready: [],
    revision: game.revision + 1,
  };
}

function setGameSessionClock(
  game: GameSession,
  minutes: number,
  increment: number
): GameSession {
  return game.minutes === minutes && game.increment === increment
    ? game
    : { ...game, minutes, increment, ready: [], revision: game.revision + 1 };
}

function setGameSessionReady(
  game: GameSession,
  actor: string,
  ready: boolean
): GameSession {
  const side = gameSessionPersonSide(game, actor);
  if (side === null) return game;
  const next = ready
    ? game.sides.filter((s) => s === side || game.ready.includes(s))
    : game.ready.filter((s) => s !== side);
  return { ...game, ready: next };
}

const FIXED_SEAT_PARTICIPANTS: Partial<
  Record<GameSessionOperation, GameSessionParticipant>
> = {
  local: LOCAL_GAME_SESSION_SIDE,
  open: OPEN_GAME_SESSION_SIDE,
  revoke: OPEN_GAME_SESSION_SIDE,
  decline: OPEN_GAME_SESSION_SIDE,
  release: OPEN_GAME_SESSION_SIDE,
  close: CLOSED_GAME_SESSION_SIDE,
};

function seatParticipant(
  choice: GameSessionChoice,
  actor: string
): GameSessionParticipant | undefined {
  if (choice.operation === 'invite')
    return { kind: 'invitation', person: choice.person };
  if (
    choice.operation === 'take' ||
    choice.operation === 'accept' ||
    choice.operation === 'claim'
  )
    return { kind: 'person', person: actor };
  return FIXED_SEAT_PARTICIPANTS[choice.operation];
}

function configureGameSeat(
  game: GameSession,
  choice: GameSessionChoice,
  actor: string
): GameSession {
  if (!('side' in choice)) return game;
  const participant = seatParticipant(choice, actor);
  return participant === undefined
    ? game
    : replaceGameSessionSide(game, choice.side, participant);
}

function swapGameSessionSides(game: GameSession): GameSession {
  const rotated = { ...game, ready: [], revision: game.revision + 1 };
  for (const side of game.sides)
    rotated[side] = game[rotatedGameSessionSide(game, side)];
  return game.sides.every(
    (side) =>
      rotated[side].kind === game[side].kind &&
      rotated[side].person === game[side].person
  )
    ? game
    : rotated;
}

export function configureGameSession(
  game: GameSession,
  choice: GameSessionChoice,
  actor: string
): GameSession {
  switch (choice.operation) {
    case 'difficulty':
      return {
        ...game,
        difficulty: { ...game.difficulty, [choice.side]: choice.difficulty },
        ready: [],
        revision: game.revision + 1,
      };
    case 'ready':
      return setGameSessionReady(game, actor, true);
    case 'unready':
      return setGameSessionReady(game, actor, false);
    case 'swap':
      return swapGameSessionSides(game);
    case 'clock':
      return setGameSessionClock(game, choice.minutes, choice.increment);
    case 'untimed':
      return setGameSessionClock(game, 0, 0);
    default:
      return configureGameSeat(game, choice, actor);
  }
}

function inheritSide(
  participant: GameSessionParticipant,
  members: readonly string[]
): GameSessionParticipant {
  return participant.kind === 'bot' ||
    participant.kind === 'local' ||
    (participant.kind === 'person' && members.includes(participant.person))
    ? participant
    : OPEN_GAME_SESSION_SIDE;
}

export function rematchGameSession(
  game: GameSession,
  id: string,
  members: readonly string[],
  rules: TurnGames
): GameSession {
  const position = rules.forPosition(game.fen);
  const next = newGameSession({
    id,
    creator: game.creator,
    position: position.configuration?.restart(game.fen) ?? position.initial(),
    sides: game.sides,
    mode: game.mode,
  });
  for (const side of game.sides) {
    const previous = rotatedGameSessionSide(game, side);
    next[side] = inheritSide(game[previous], members);
    next.difficulty[side] = game.difficulty[previous];
  }
  return { ...next, minutes: game.minutes, increment: game.increment };
}
