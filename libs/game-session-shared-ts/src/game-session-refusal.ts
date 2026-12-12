import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import type {
  GameSessionChoice,
  GameSessionOperation,
} from './game-session-choice';
import {
  gameSessionCreatorCan,
  gameSessionCreatorScoped,
} from './game-session-creator-permission';
import { gameSessionPermission } from './game-session-permissions';
import type {
  GameSession,
  GameSessionParticipant,
  GameSessionSide,
} from './game-session-state';
import {
  gameSessionPersonSide,
  gameSessionStartable,
  gameSessionTerminal,
} from './game-session-state';

export const GAME_SESSION_AWAY_CLAIM_MS = 60_000;

export type GameSessionRoom = {
  readonly members: readonly string[];
  readonly restricted: (a: string, b: string) => boolean;
  readonly awaySince: (person: string) => number | null;
  readonly now: number;
};

export const GAME_SESSION_SETTING_OPERATIONS: readonly GameSessionOperation[] =
  [
    'local',
    'rules',
    'take',
    'difficulty',
    'open',
    'close',
    'invite',
    'accept',
    'decline',
    'revoke',
    'claim',
    'release',
    'ready',
    'unready',
    'swap',
    'clock',
    'untimed',
  ];
const PARTICIPANT_OPERATIONS: readonly GameSessionOperation[] = [
  'ready',
  'unready',
  'resign',
  'offer',
  'claimWin',
  'commit',
  'reclaim',
];
const ACTIVE_GAME_OPERATIONS: readonly GameSessionOperation[] = [
  'resign',
  'offer',
  'agree',
  'reject',
  'move',
  'claimWin',
  'commit',
  'reclaim',
];

function firstRefusal(checks: readonly (() => string)[]): string {
  for (const check of checks) {
    const refusal = check();
    if (refusal !== '') return refusal;
  }
  return '';
}

function choiceParticipant(
  game: GameSession,
  choice: GameSessionChoice
): GameSessionParticipant | null {
  return 'side' in choice ? game[choice.side] : null;
}

function creationRefusal(
  game: GameSession | null,
  operation: GameSessionOperation
): string {
  if (game === null) return operation === 'rematch' ? 'no finished game' : '';
  return gameSessionTerminal(game) ? '' : 'finish or cancel first';
}

function statusRefusal(game: GameSession, choice: GameSessionChoice): string {
  if (game.status === 'completed') return 'finished';
  if (game.status === 'cancelled') return 'cancelled';
  return game.status !== 'configuring' &&
    GAME_SESSION_SETTING_OPERATIONS.includes(choice.operation)
    ? 'already started'
    : '';
}

function lifecycleRefusal(
  game: GameSession | null,
  choice: GameSessionChoice
): string {
  if (choice.operation === 'create' || choice.operation === 'rematch')
    return creationRefusal(game, choice.operation);
  if (game === null) return 'no Game Session';
  return statusRefusal(game, choice);
}

function reservedFor(game: GameSession, person: string): boolean {
  return game.sides.some((side) => game[side].person === person);
}

function claimRefusal(
  game: GameSession,
  choice: GameSessionChoice,
  actor: string,
  room: GameSessionRoom
): string {
  if (choice.operation !== 'claim') return '';
  if (room.restricted(game.creator, actor)) return 'side not available';
  const participant = game[choice.side];
  if (participant.kind !== 'open')
    return participant.kind === 'person' && participant.person === actor
      ? ''
      : 'not an open place';
  return reservedFor(game, actor) ? 'one side per person' : '';
}

function invitationRefusal(
  game: GameSession,
  choice: GameSessionChoice,
  room: GameSessionRoom
): string {
  if (choice.operation !== 'invite') return '';
  const participant = choiceParticipant(game, choice);
  if (!room.members.includes(choice.person)) return 'person not in the space';
  if (room.restricted(game.creator, choice.person)) return 'cannot be invited';
  return reservedFor(game, choice.person) &&
    participant?.person !== choice.person
    ? 'one side per person'
    : '';
}

function takeRefusal(
  game: GameSession,
  choice: GameSessionChoice,
  actor: string
): string {
  if (choice.operation !== 'take' || !reservedFor(game, actor)) return '';
  return choiceParticipant(game, choice)?.person === actor
    ? ''
    : 'one side per person';
}

function invitationResponseRefusal(
  game: GameSession,
  choice: GameSessionChoice,
  actor: string
): string {
  const participant = choiceParticipant(game, choice);
  if (
    (choice.operation === 'accept' || choice.operation === 'decline') &&
    (participant?.kind !== 'invitation' || participant.person !== actor)
  )
    return 'not your invitation';
  if (choice.operation === 'revoke' && participant?.kind !== 'invitation')
    return 'no invitation';
  return '';
}

function releaseRefusal(
  game: GameSession,
  choice: GameSessionChoice,
  actor: string
): string {
  if (choice.operation !== 'release') return '';
  const participant = choiceParticipant(game, choice);
  return participant?.kind !== 'person' || participant.person !== actor
    ? 'not your side'
    : '';
}

function participationRefusal(
  game: GameSession,
  choice: GameSessionChoice,
  actor: string
): string {
  return PARTICIPANT_OPERATIONS.includes(choice.operation) &&
    gameSessionPersonSide(game, actor) === null
    ? 'not a participant'
    : '';
}

function relationshipRefusal(
  game: GameSession,
  choice: GameSessionChoice,
  actor: string,
  room: GameSessionRoom
): string {
  return firstRefusal([
    () => takeRefusal(game, choice, actor),
    () => invitationRefusal(game, choice, room),
    () => invitationResponseRefusal(game, choice, actor),
    () => claimRefusal(game, choice, actor, room),
    () => releaseRefusal(game, choice, actor),
    () => participationRefusal(game, choice, actor),
  ]);
}

function startRefusal(game: GameSession, choice: GameSessionChoice): string {
  if (choice.operation !== 'start' || game.status !== 'configuring') return '';
  if (
    !game.sides.every(
      (side) =>
        game[side].kind === 'person' ||
        game[side].kind === 'bot' ||
        game[side].kind === 'local'
    )
  )
    return game.sides.length === 2
      ? 'both sides need participants'
      : 'every side needs a participant';
  return gameSessionStartable(game) ? '' : 'every person must be ready';
}

export function gameSessionCancelRefusal(
  game: GameSession,
  actor: string
): string {
  if (gameSessionCreatorCan(game, actor, PERMISSION.gameSessionCancel))
    return '';
  if (
    gameSessionPersonSide(game, actor) === null ||
    game.status !== 'active' ||
    game.sides.length !== 2 ||
    !game.sides.every((side) => game[side].kind === 'person')
  )
    return 'only the creator';
  return game.moves.length >= game.sides.length ? 'resign instead' : '';
}

function claimWinRefusal(
  game: GameSession,
  actor: string,
  room: GameSessionRoom
): string {
  const side = gameSessionPersonSide(game, actor);
  if (side === null) return 'not a participant';
  if (game.sides.length > 2) return 'may still return';
  return game.sides
    .filter((other) => other !== side)
    .some((other) => {
      const participant = game[other];
      const since =
        participant.kind === 'person'
          ? room.awaySince(participant.person)
          : null;
      return since !== null && room.now - since >= GAME_SESSION_AWAY_CLAIM_MS;
    })
    ? ''
    : 'may still return';
}

function drawOfferRefusal(
  game: GameSession,
  choice: GameSessionChoice
): string {
  if (
    choice.operation !== 'offer' ||
    game.sides.every((side) => game[side].kind === 'person')
  )
    return '';
  return game.sides.length === 2
    ? 'draw agreement needs two people'
    : 'draw agreement needs every participant to be a person';
}

function inactiveRefusal(game: GameSession, choice: GameSessionChoice): string {
  return ACTIVE_GAME_OPERATIONS.includes(choice.operation) &&
    game.status !== 'active'
    ? 'not started'
    : '';
}

function declinedOfferRefusal(
  game: GameSession,
  choice: GameSessionChoice,
  actor: string
): string {
  return choice.operation === 'offer' && game.declinedOffers.includes(actor)
    ? 'offer again after moving'
    : '';
}

function cancelOrWinClaimRefusal(
  game: GameSession,
  choice: GameSessionChoice,
  actor: string,
  room: GameSessionRoom
): string {
  if (choice.operation === 'cancel')
    return gameSessionCancelRefusal(game, actor);
  if (choice.operation === 'claimWin')
    return claimWinRefusal(game, actor, room);
  return '';
}

function drawAnswerRefusal(
  game: GameSession,
  choice: GameSessionChoice,
  actor: string
): string {
  if (choice.operation !== 'agree' && choice.operation !== 'reject') return '';
  return gameSessionPersonSide(game, actor) === null ||
    game.drawOfferedBy === '' ||
    game.drawOfferedBy === actor
    ? 'not the other participant'
    : '';
}

function playRefusal(
  game: GameSession,
  choice: GameSessionChoice,
  actor: string,
  room: GameSessionRoom
): string {
  return firstRefusal([
    () => inactiveRefusal(game, choice),
    () => drawOfferRefusal(game, choice),
    () => declinedOfferRefusal(game, choice, actor),
    () => cancelOrWinClaimRefusal(game, choice, actor, room),
    () => drawAnswerRefusal(game, choice, actor),
    () => startRefusal(game, choice),
    () => turnRefusal(game, choice, actor),
  ]);
}

function reclaimRefusal(
  game: GameSession,
  side: GameSessionSide | null
): string {
  return side !== null && game.standIns.includes(side)
    ? ''
    : 'no stand-in plays your side';
}

function turnRefusal(
  game: GameSession,
  choice: GameSessionChoice,
  actor: string
): string {
  const side = gameSessionPersonSide(game, actor);
  if (choice.operation === 'reclaim') return reclaimRefusal(game, side);
  if (choice.operation !== 'move' && choice.operation !== 'commit') return '';
  if (side !== null && game.standIns.includes(side))
    return 'a stand-in plays your side';
  const refusal =
    choice.operation === 'commit'
      ? commitRefusal(game, side)
      : moveTurnRefusal(game, actor);
  if (refusal !== '') return refusal;
  return choice.ply === game.moves.length ? '' : 'board changed';
}

function commitRefusal(
  game: GameSession,
  side: GameSessionSide | null
): string {
  if (side === null) return 'not a participant';
  if (game.committed.includes(side)) return 'already chosen';
  return game.awaiting.includes(side) ? '' : 'nothing to choose now';
}

function moveTurnRefusal(game: GameSession, actor: string): string {
  if (game.awaiting.length > 0) return 'every side chooses first';
  return game[game.turn].kind === 'person' && game[game.turn].person === actor
    ? ''
    : 'only the participant to move may play';
}

export function gameSessionCreatorRefusal(
  game: GameSession | null,
  choice: GameSessionChoice,
  actor: string
): string {
  const key = gameSessionPermission(choice.operation);
  if (
    game === null ||
    (key === PERMISSION.gameSessionCancel &&
      gameSessionPersonSide(game, actor) !== null) ||
    !gameSessionCreatorScoped(key) ||
    gameSessionCreatorCan(game, actor, key)
  )
    return '';
  return 'only the creator';
}

function gameIdentityRefusal(
  game: GameSession | null,
  choice: GameSessionChoice
): string {
  return choice.gameId !== (game?.id ?? null) ? 'choices changed' : '';
}

function revisionRefusal(game: GameSession, choice: GameSessionChoice): string {
  return (GAME_SESSION_SETTING_OPERATIONS.includes(choice.operation) ||
    choice.operation === 'start' ||
    choice.operation === 'cancel') &&
    choice.revision !== game.revision
    ? 'choices changed'
    : '';
}

function sideRefusal(game: GameSession, choice: GameSessionChoice): string {
  return 'side' in choice && !game.sides.includes(choice.side)
    ? 'side not available'
    : '';
}

function clockRefusal(choice: GameSessionChoice): string {
  if (choice.operation !== 'clock') return '';
  return !Number.isInteger(choice.minutes) ||
    choice.minutes < 1 ||
    choice.minutes > 180 ||
    !Number.isInteger(choice.increment) ||
    choice.increment < 0 ||
    choice.increment > 60
    ? 'invalid time choice'
    : '';
}

function existingGameRefusal(
  game: GameSession,
  choice: GameSessionChoice,
  actor: string,
  room: GameSessionRoom
): string {
  return firstRefusal([
    () => revisionRefusal(game, choice),
    () => sideRefusal(game, choice),
    () => relationshipRefusal(game, choice, actor, room),
    () => clockRefusal(choice),
    () => playRefusal(game, choice, actor, room),
  ]);
}

export function gameSessionRefusal(
  game: GameSession | null,
  choice: GameSessionChoice,
  actor: string,
  room: GameSessionRoom
): string {
  if (!room.members.includes(actor)) return 'not in the space';
  const beforeGame = firstRefusal([
    () => gameSessionCreatorRefusal(game, choice, actor),
    () => lifecycleRefusal(game, choice),
    () => gameIdentityRefusal(game, choice),
  ]);
  if (beforeGame !== '') return beforeGame;
  if (game === null) return '';
  return existingGameRefusal(game, choice, actor, room);
}
