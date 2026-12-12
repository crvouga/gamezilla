import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { gameSessionAwaySince } from '@libs/game-session-shared-ts/game-session-absence';
import { GameSessionAvailableAttr } from '@libs/game-session-shared-ts/game-session-availability';
import { soloGameSession } from '@libs/game-session-shared-ts/game-session-local';
import {
  type GameSession,
  type GameSessionSide,
  type GameSessions,
  GameSessionsAttr,
  gameSessionPersonSide,
  gameSessionTerminal,
  gameSessionUnderWay,
  type PlayMode,
} from '@libs/game-session-shared-ts/game-session-state';
import { gameSessionChoiceWaits } from '@libs/game-session-shared-ts/game-session-waiting-move';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { useSyncedProfiles } from '@libs/profile-client-ts/use-synced-profiles';
import { useSpaceRoomSessionId } from '@libs/spaces-client-ts/space-room-context';
import { useShownInMode } from '@libs/spaces-client-ts/use-mode-visit';
import { useSpaceCan } from '@libs/spaces-client-ts/use-space-can';
import { useSpaceDecision } from '@libs/spaces-client-ts/use-space-decision';
import { useSpaceRoomSelector } from '@libs/spaces-client-ts/use-space-room-selector';
import {
  SpaceMembersRoomAttr,
  spaceSeatMemberIds,
} from '@libs/spaces-shared-ts/space-members-messages';
import { RoomMetaAttr } from '@pkgs/room-root-client-ts/room-meta';
import { useTurnGames } from '@pkgs/turn-game-client-ts/turn-games-context';
import { gameSides } from '@pkgs/turn-game-shared-ts/game-rules';
import { type Accessor, createMemo } from 'solid-js';
import { useGameSessionChoices } from './use-game-session-choices';
import { useGameSessionCommand } from './use-game-session-command';
import { useGameSessionCommitment } from './use-game-session-commitment';
import { useGameSessionHand } from './use-game-session-hand';
import { useGameSessionPrivateSetup } from './use-game-session-private-setup';
import { useRoomSimulation } from './use-room-simulation';
import { useVisibleGameSessions } from './use-visible-game-sessions';

type SelectedGameSessions = GameSessions & {
  readonly elsewhere: GameSession | null;
};

type TurnGameRules = ReturnType<typeof useTurnGames>;

function selectedDefinition(
  rules: TurnGameRules,
  current: GameSession | null,
  previous: SelectedGameSessions | undefined,
  gameId: Accessor<string>
) {
  const followsCurrent =
    current !== null &&
    (!gameSessionTerminal(current) || previous?.current?.id === current.id);
  return followsCurrent ? rules.forPosition(current.fen) : rules.byId(gameId());
}

function placeSelection(
  recognized: GameSession | null,
  mode: PlayMode
): Pick<SelectedGameSessions, 'current' | 'elsewhere'> {
  if (recognized !== null && belongsToMode(recognized, mode))
    return { current: recognized, elsewhere: null };
  return {
    current: null,
    elsewhere:
      recognized !== null && !gameSessionTerminal(recognized)
        ? recognized
        : null,
  };
}

function useSelectedGameSessions(
  visible: Accessor<GameSessions>,
  gameId: Accessor<string>,
  mode: PlayMode
) {
  const rules = useTurnGames();
  return createMemo<SelectedGameSessions>((previous) => {
    const { current, history } = visible();
    const definition = selectedDefinition(rules, current, previous, gameId);
    const recognized =
      current !== null && definition.recognizes(current.fen) ? current : null;
    return {
      ...placeSelection(recognized, mode),
      history: history.filter((game) => definition.recognizes(game.fen)),
    };
  });
}

function useShownGameSessions(
  visible: Accessor<GameSessions>
): Accessor<GameSessions> {
  const current = useShownInMode(
    () => visible().current,
    (game) => game.id,
    gameSessionTerminal
  );
  return createMemo(() => ({ ...visible(), current: current() }));
}

function useGameSessionSelection(gameId: Accessor<string>, mode: PlayMode) {
  const roomGames = useSpaceRoomSelector(GameSessionsAttr.from);
  const visible = useVisibleGameSessions(roomGames);
  const games = useSelectedGameSessions(
    useShownGameSessions(visible),
    gameId,
    mode
  );
  const current = createMemo(() => games().current);
  return { roomGames, visible, games, current };
}

function useCanSubmit(
  connected: Accessor<boolean>,
  permissions: Pick<GameSessionPermissions, 'canCreate'>,
  current: Accessor<GameSession | null>,
  myId: Accessor<string>
): Accessor<boolean> {
  const rules = useTurnGames();
  return createMemo(
    () =>
      connected() ||
      (permissions.canCreate() &&
        current()?.creator === myId() &&
        soloGameSession(current(), rules))
  );
}

function useMySide(
  current: Accessor<GameSession | null>,
  myId: Accessor<string>
): Accessor<GameSessionSide | null> {
  return createMemo(() => {
    const game = current();
    return game === null ? null : gameSessionPersonSide(game, myId());
  });
}

function belongsToMode(game: GameSession, mode: PlayMode): boolean {
  return game.mode === mode || game.status === 'active';
}

function useOtherGame(
  current: Accessor<GameSession | null>,
  gameId: Accessor<string>
): Accessor<boolean> {
  const rules = useTurnGames();
  return createMemo(() => {
    const game = current();
    return game !== null && !rules.byId(gameId()).recognizes(game.fen);
  });
}
function useAwayParticipants() {
  return useSpaceRoomSelector((state) =>
    Object.fromEntries(
      Object.keys(SpaceMembersRoomAttr.away.from(state)).map((person) => [
        person,
        gameSessionAwaySince(state, person),
      ])
    )
  );
}

function useMovesWait(
  connected: Accessor<boolean>,
  current: Accessor<GameSession | null>,
  myId: Accessor<string>
): Accessor<boolean> {
  const rules = useTurnGames();
  return createMemo(
    () =>
      !connected() &&
      gameSessionChoiceWaits(current(), { operation: 'move' }, rules, myId())
  );
}

function useGameSessionProfiles(
  current: Accessor<GameSession | null>,
  members: Accessor<readonly string[]>
): void {
  useSyncedProfiles(() => {
    const game = current();
    return game === null
      ? members()
      : [
          ...members(),
          game.creator,
          ...game.sides.map((side) => game[side].person),
        ];
  });
}

export type GameSessionScreenModel = ReturnType<typeof useGameSessionScreen>;

export type GameSessionFrameModel = Pick<
  GameSessionScreenModel,
  | 'current'
  | 'submitting'
  | 'mySide'
  | 'connected'
  | 'waiting'
  | 'canSubmit'
  | 'canPlay'
  | 'canCancel'
  | 'movesWait'
  | 'myId'
  | 'sharedAvailable'
  | 'awaySince'
>;

type GameSessionPermissions = ReturnType<typeof useGameSessionPermissions>;

function useGameSessionPermissions(scope: Accessor<string>) {
  return {
    canCreate: useSpaceCan(scope, PERMISSION.gameSessionCreate),
    canConfigure: useSpaceCan(scope, PERMISSION.gameSessionConfigure),
    canInvite: useSpaceCan(scope, PERMISSION.gameSessionInvite),
    canBot: useSpaceCan(scope, PERMISSION.gameSessionBot),
    canStart: useSpaceCan(scope, PERMISSION.gameSessionStart),
    canCancel: useSpaceCan(scope, PERMISSION.gameSessionCancel),
    canJoin: useSpaceCan(scope, PERMISSION.gameSessionJoin),
    canPlay: useSpaceCan(scope, PERMISSION.gameSessionPlay),
  };
}

function leavingSetup(leaving: {
  readonly current: Accessor<GameSession | null>;
  readonly myId: Accessor<string>;
  readonly canCancel: Accessor<boolean>;
  readonly cancel: () => Promise<void>;
  readonly back: () => void;
}) {
  return async (): Promise<void> => {
    const game = leaving.current();
    if (
      game?.status === 'configuring' &&
      game.creator === leaving.myId() &&
      leaving.canCancel()
    )
      await leaving.cancel().catch(() => undefined);
    leaving.back();
  };
}

function useSpaceConnected(): Accessor<boolean> {
  return useSpaceRoomSelector(
    (s) => RoomMetaAttr.isConnected.from(s) && RoomMetaAttr.isSynced.from(s)
  );
}

function useGameSessionScope(): Accessor<string> {
  const spaceId = useSpaceRoomSessionId();
  return () => spaceId() ?? '';
}

function useGameSessionPresence(current: Accessor<GameSession | null>) {
  const members = useSpaceRoomSelector(spaceSeatMemberIds);
  const away = useAwayParticipants();
  const sharedAvailable = useSpaceRoomSelector(GameSessionAvailableAttr.from);
  const connected = useSpaceConnected();
  useGameSessionProfiles(current, members);
  return { members, away, sharedAvailable, connected };
}

function useGameSessionWorkflow(args: {
  readonly current: Accessor<GameSession | null>;
  readonly visible: Accessor<GameSessions>;
  readonly myId: Accessor<string>;
  readonly gameId: Accessor<string>;
  readonly canPlay: Accessor<boolean>;
}) {
  const { current, visible, myId, gameId } = args;
  const simulation = useRoomSimulation(current, myId, args.canPlay);
  const command = useGameSessionCommand(simulation.chooseLocal);
  const privateSetup = useGameSessionPrivateSetup(current, myId);
  const choices = useGameSessionChoices({
    myId,
    gameId,
    current: () => visible().current,
    latest: command.current,
    send: command.send,
    privateSetup,
  });
  return { simulation, command, privateSetup, choices };
}

function useGameSessionOverview(args: {
  readonly gameId: Accessor<string>;
  readonly current: Accessor<GameSession | null>;
  readonly games: Accessor<SelectedGameSessions>;
  readonly myId: Accessor<string>;
  readonly away: Accessor<Record<string, number | null>>;
}) {
  const { gameId, current, games, myId, away } = args;
  const rules = useTurnGames();
  return {
    sides: () => current()?.sides ?? gameSides(rules.byId(gameId())),
    otherGame: useOtherGame(current, gameId),
    elsewhere: createMemo(() => games().elsewhere),
    quickStart: () => rules.byId(gameId()).setup === undefined,
    mySide: useMySide(current, myId),
    awaySince: (person: string): number | null => away()[person] ?? null,
  };
}

export function useGameSessionScreen(
  mode: PlayMode,
  back: () => void,
  gameId: Accessor<string>,
  openHistory?: () => void
) {
  const myId = useMyId();
  const scope = useGameSessionScope();
  const { roomGames, visible, games, current } = useGameSessionSelection(
    gameId,
    mode
  );
  const { members, away, sharedAvailable, connected } =
    useGameSessionPresence(current);
  const permissions = useGameSessionPermissions(scope);
  const canSubmit = useCanSubmit(connected, permissions, current, myId);
  const { simulation, command, privateSetup, choices } = useGameSessionWorkflow(
    {
      current,
      visible,
      myId,
      gameId,
      canPlay: permissions.canPlay,
    }
  );
  return {
    myId,
    games,
    current,
    ...useGameSessionOverview({ gameId, current, games, myId, away }),
    members,
    connected,
    canSubmit,
    simulation,
    sharedAvailable,
    ...choices,
    privateSetup,
    ownHand: useGameSessionHand(current, myId),
    ownCommitment: useGameSessionCommitment(current, myId),
    attempt: command.send,
    error: command.error,
    settled: command.settled,
    submitting: command.submitting,
    waiting: command.waiting,
    movesWait: useMovesWait(connected, current, myId),
    away,
    watchDecision: useSpaceDecision(scope, PERMISSION.gameSessionWatch),
    ...permissions,
    underWay: createMemo(() => gameSessionUnderWay(roomGames())),
    back,
    leaveSetup: leavingSetup({
      current,
      myId,
      canCancel: permissions.canCancel,
      cancel: () => choices.choose({ operation: 'cancel' }),
      back,
    }),
    openHistory,
  };
}
