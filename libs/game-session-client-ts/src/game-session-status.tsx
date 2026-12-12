import {
  gameSessionOutcomeReason,
  gameSessionWinners,
} from '@libs/game-session-shared-ts/game-session-outcome';
import type {
  GameSession,
  GameSessionSide,
} from '@libs/game-session-shared-ts/game-session-state';
import {
  gameSessionStartable,
  gameSessionTimeLeft,
} from '@libs/game-session-shared-ts/game-session-state';
import { useModeration } from '@libs/moderation-client-ts/moderation-context';
import { usernameText } from '@libs/moderation-shared-ts/display';
import type { AppModeration } from '@libs/moderation-shared-ts/policy';
import type { UserWritten } from '@libs/moderation-shared-ts/user-written';
import { useProfileUsername } from '@libs/profile-client-ts/use-profile-column';
import { t } from '@lingui/core/macro';
import { createTimedValue } from '@pkgs/clock-client-ts/solid';
import type {
  GameTurnPillEmphasis,
  GameTurnPillTone,
} from '@pkgs/game-ui-client-ts/game-turn-pill';
import { useGamePresentation } from '@pkgs/turn-game-client-ts/turn-games-context';
import { useGameSideLabel } from '@pkgs/turn-game-client-ts/use-game-side-label';
import type { GamePlayerName } from '@pkgs/turn-game-shared-ts/game-frame';
import type { GamePresentation } from '@pkgs/turn-game-shared-ts/game-presentation';
import type { BotDifficulty } from '@pkgs/turn-game-shared-ts/game-rules';
import { type Accessor, createMemo } from 'solid-js';
import type {
  FrameClock,
  FrameConnection,
  FrameStatus,
} from './game-frame-view-types';
import { botName } from './game-session-bot-name';
import { useBotLevel } from './game-session-person';
import { sideRecord } from './game-session-side-record';
import { sideNames } from './side-names';
import type {
  GameSessionFrameModel,
  GameSessionScreenModel,
} from './use-game-session-screen';

function shownName(
  moderation: AppModeration,
  username: UserWritten<'username'> | null,
  profileId: string
): string | null {
  const text = usernameText(moderation, username, profileId);
  return text.length > 0 ? text : null;
}

function participantName(
  game: GameSession,
  side: GameSessionSide,
  name: string | null,
  level: BotDifficulty | undefined
): string {
  switch (game[side].kind) {
    case 'person':
      return name ?? t`Person`;
    case 'invitation':
      return t`Invited person: ${name ?? t`Person`}`;
    case 'bot':
      return botName(level);
    case 'local':
      return t`Player on this device`;
    case 'open':
      return t`Open place`;
    case 'closed':
      return t`Closed place`;
  }
}

function drawnDescription(reason: string): string {
  if (reason === 'timeout')
    return t`Game drawn because a participant ran out of time.`;
  if (reason === 'participant withdrew')
    return t`Game drawn because a participant withdrew.`;
  if (reason === 'agreement') return t`Game drawn by agreement.`;
  return t`Game drawn.`;
}

function realTimeDescription(
  game: GameSession,
  presentation: GamePresentation,
  viewer: GameSessionSide | null,
  nameOf: GamePlayerName
): string {
  if (game.execution?.phase === 'paused')
    return t`Paused while a player returns.`;
  return (
    presentation.frame.turnStatus(game.fen, viewer, game.committed, nameOf) ??
    t`Game in progress.`
  );
}

function secretChoiceDescription(
  game: GameSession,
  viewer: GameSessionSide | null
): string {
  const chosen = game.committed.length;
  const total = game.awaiting.length + chosen;
  return viewer !== null && game.awaiting.includes(viewer)
    ? t`Secret choices: ${chosen} of ${total} made. Make yours on the board.`
    : t`Secret choices: ${chosen} of ${total} made.`;
}

function activeGameDescription(
  game: GameSession,
  presentation: GamePresentation,
  viewer: GameSessionSide | null,
  nameOf: GamePlayerName
): string {
  if (game.awaiting.length > 0) return secretChoiceDescription(game, viewer);
  if (game.execution !== undefined)
    return realTimeDescription(game, presentation, viewer, nameOf);
  const player = presentation.sideLabel(game.turn);
  if (game.standIns.includes(game.turn))
    return t`${player} to move, played by a stand-in bot.`;
  return (
    presentation.frame.turnStatus(game.fen, viewer, game.committed, nameOf) ??
    t`${player} to move.`
  );
}

function finishedGameDescription(
  game: GameSession,
  presentation: GamePresentation
): string {
  if (game.status === 'cancelled') return t`Game cancelled.`;
  if (game.outcome === 'draw') return drawnDescription(game.outcomeReason);
  return completedGameDescription(game, presentation);
}

function gameStateDescription(
  game: GameSession,
  presentation: GamePresentation,
  viewer: GameSessionSide | null,
  nameOf: GamePlayerName
): string {
  if (game.status === 'cancelled' || game.status === 'completed')
    return finishedGameDescription(game, presentation);
  if (game.status === 'active')
    return activeGameDescription(game, presentation, viewer, nameOf);
  return gameSessionStartable(game)
    ? t`Ready to start.`
    : t`Waiting for participants and readiness.`;
}

export function useSeatName(
  model: GameSessionFrameModel,
  side: GameSessionSide
): () => string {
  const person = () => model.current()?.[side].person ?? '';
  const name = useProfileUsername(person);
  const moderation = useModeration();
  const level = useBotLevel({ model, side });
  return () => {
    const game = model.current();
    if (game === null || name.isLoading()) return '';
    return participantName(
      game,
      side,
      shownName(moderation(), name.value(), person()),
      level()
    );
  };
}

export function useSeatNames(
  model: GameSessionFrameModel
): Readonly<Record<GameSessionSide, () => string>> {
  return sideRecord((side) => useSeatName(model, side));
}

function useLineupDescription(model: GameSessionFrameModel): () => string {
  const gameSideLabel = useGameSideLabel();
  const names = useSeatNames(model);
  return createMemo(() => {
    const game = model.current();
    return game === null
      ? ''
      : game.sides
          .map((side) => `${gameSideLabel(game.fen, side)}: ${names[side]()}.`)
          .join(' ');
  });
}

function completedGameDescription(
  game: GameSession,
  presentation: GamePresentation
): string {
  const winners = gameSessionWinners(game);
  const reason = game.outcome.includes('resignation')
    ? t`resignation`
    : game.outcome.includes('time')
      ? t`time`
      : game.outcome.includes('stayed away')
        ? t`opponent staying away`
        : presentation.endingLabel(gameSessionOutcomeReason(game.outcome));
  if (winners.length > 1) {
    const names = sideNames(winners.map(presentation.sideLabel));
    return t`${names} win by ${reason}.`;
  }
  const winner = presentation.sideLabel(winners[0] ?? 'white');
  return t`${winner} wins by ${reason}.`;
}

function clockLabel(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function secondsLeft(
  game: GameSession | null,
  side: GameSessionSide,
  now: number
): number {
  if (game === null || game.minutes <= 0 || !game.sides.includes(side))
    return 0;
  return game.status === 'configuring'
    ? game.minutes * 60
    : Math.ceil(gameSessionTimeLeft(game, side, now) / 1000);
}

export function useSideClock(
  model: GameSessionScreenModel,
  side: GameSessionSide
): Accessor<FrameClock | null> {
  const seconds = createTimedValue(
    (now) => secondsLeft(model.current(), side, now),
    (left, now) => {
      const game = model.current();
      return game !== null &&
        game.minutes > 0 &&
        game.status === 'active' &&
        game.turn === side &&
        left > 0
        ? now + gameSessionTimeLeft(game, side, now) - (left - 1) * 1000
        : null;
    }
  );
  return () => {
    const game = model.current();
    if (game === null || game.minutes <= 0) return null;
    return {
      value: clockLabel(seconds()),
      active: game.status === 'active' && game.turn === side,
    };
  };
}

export function useSideClocks(
  model: GameSessionScreenModel
): Readonly<Record<GameSessionSide, Accessor<FrameClock | null>>> {
  return sideRecord((side) => useSideClock(model, side));
}

function plainTurnLine(
  game: GameSession,
  presentation: GamePresentation,
  viewer: GameSessionSide | null,
  nameOf: GamePlayerName
): boolean {
  return (
    game.status === 'active' &&
    game.awaiting.length === 0 &&
    game.execution?.phase !== 'paused' &&
    !game.standIns.includes(game.turn) &&
    presentation.frame.turnStatus(game.fen, viewer, game.committed, nameOf) ===
      null
  );
}

export function useFrameStatus(
  model: GameSessionFrameModel
): Accessor<FrameStatus | null> {
  const lineup = useLineupDescription(model);
  const names = useSeatNames(model);
  const nameOf: GamePlayerName = (side) => names[side]() || null;
  const presentation = useGamePresentation();
  return createMemo(() => {
    const game = model.current();
    if (game === null) return null;
    const plainTurn = plainTurnLine(
      game,
      presentation(game.fen),
      model.mySide(),
      nameOf
    );
    const turnOffline =
      plainTurn &&
      game.turn === model.mySide() &&
      frameConnection(model) === 'needed';
    return {
      lineup: lineup(),
      description: turnOffline
        ? t`Your move, once you are back online.`
        : gameStateDescription(
            game,
            presentation(game.fen),
            model.mySide(),
            nameOf
          ),
      plainTurn: plainTurn && !turnOffline,
      emphasis: frameViewerHeld(model)
        ? 'neutral'
        : statusEmphasis(game, model.mySide()),
      tone: statusTone(game),
      sending: model.submitting(),
      minutes: game.minutes,
      increment: game.increment,
      target: presentation(game.fen).frame.target?.(game.fen),
    };
  });
}

export function frameConnection(
  model: Pick<GameSessionScreenModel, 'connected' | 'waiting' | 'canSubmit'>
): FrameConnection {
  if (model.connected()) return 'online';
  if (model.waiting()) return 'waiting';
  return model.canSubmit() ? 'offline-local' : 'needed';
}

export function frameViewerHeld(
  model: Pick<
    GameSessionScreenModel,
    'submitting' | 'connected' | 'waiting' | 'canSubmit'
  >
): boolean {
  if (model.submitting()) return true;
  const connection = frameConnection(model);
  return connection === 'needed' || connection === 'waiting';
}

function statusEmphasis(
  game: GameSession,
  mySide: GameSessionSide | null
): GameTurnPillEmphasis {
  if (game.status !== 'active' || mySide === null) return 'neutral';
  const mine =
    game.awaiting.length > 0
      ? game.awaiting.includes(mySide)
      : game.turn === mySide;
  return mine ? 'yours' : 'thinking';
}

function statusTone(game: GameSession): GameTurnPillTone {
  return game.status === 'configuring' && gameSessionStartable(game)
    ? 'success'
    : 'neutral';
}

export function usePersonName(person: () => string): () => string {
  const name = useProfileUsername(person);
  const moderation = useModeration();
  return () => {
    if (name.isLoading()) return '';
    return shownName(moderation(), name.value(), person()) ?? '';
  };
}
