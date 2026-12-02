import { abortMultiplayerMutation } from '@libs/game-matchmaking-shared-ts/abort-multiplayer-mutation';
import { chooseMultiplayerSetupMutation } from '@libs/game-matchmaking-shared-ts/choose-multiplayer-setup-mutation';
import { findNewOpponentMutation } from '@libs/game-matchmaking-shared-ts/find-new-opponent-mutation';
import { findOpponentMutation } from '@libs/game-matchmaking-shared-ts/find-opponent-mutation';
import { defaultMatchChoice } from '@libs/game-matchmaking-shared-ts/match-choice';
import {
  acceptMultiplayerDrawMutation,
  declineMultiplayerDrawMutation,
  offerMultiplayerDrawMutation,
} from '@libs/game-matchmaking-shared-ts/multiplayer-draw-mutations';
import {
  acceptMultiplayerRematchMutation,
  declineMultiplayerRematchMutation,
  offerMultiplayerRematchMutation,
} from '@libs/game-matchmaking-shared-ts/multiplayer-rematch-mutations';
import { playMultiplayerMoveMutation } from '@libs/game-matchmaking-shared-ts/play-multiplayer-move-mutation';
import { resignMultiplayerMutation } from '@libs/game-matchmaking-shared-ts/resign-multiplayer-mutation';
import { settleMultiplayerClockMutation } from '@libs/game-matchmaking-shared-ts/settle-multiplayer-clock-mutation';
import { stopFindingOpponentMutation } from '@libs/game-matchmaking-shared-ts/stop-finding-opponent-mutation';
import {
  GameSessionsAttr,
  gameSessionActiveParticipant,
} from '@libs/game-session-shared-ts/game-session-state';
import {
  useDecision,
  useUnfinishedGamesDecision,
} from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { unfinishedGamesOffer } from '@libs/permissions-shared-ts/unfinished-games-permission';
import { useSpaceRoomSelector } from '@libs/spaces-client-ts/use-space-room-selector';
import type { Decision } from '@pkgs/permissions-shared-ts/decision';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import { useSyncEngineInstance } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type {
  MutateResult,
  Mutation,
  MutationFailure,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import { useGameCuePort } from '@pkgs/turn-game-client-ts/game-cue-port';
import { useTurnGames } from '@pkgs/turn-game-client-ts/turn-games-context';
import { useCreateId } from '@pkgs/uuid-client-ts/solid';
import { createSignal } from 'solid-js';
import { useMatchedGameToday } from './use-matched-game-today';
import type { MultiplayerData } from './use-multiplayer-data';
import { type UnfinishedGame, useUnfinishedGame } from './use-unfinished-game';

const REFUSED = 'Multiplayer game could not accept that command.';

type Send = <A>(mutation: Mutation<A>, args: A) => Promise<void>;

type GameCommandArgs = {
  readonly spaceId: string;
  readonly gameId: string;
  readonly requestId: string;
};

type Commands = {
  readonly send: Send;
  readonly spaceId: () => string;
  readonly requestId: () => string;
};

function isDecision(value: unknown): value is Decision {
  return (
    typeof value === 'object' &&
    value !== null &&
    'allowed' in value &&
    typeof value.allowed === 'boolean' &&
    'policyVersion' in value &&
    typeof value.policyVersion === 'string'
  );
}

function decisionOf(
  failure: MutationFailure | undefined
): Decision | undefined {
  const decision: unknown = failure?.meta?.['decision'];
  return isDecision(decision) ? decision : undefined;
}

function useRefusals() {
  const sync = useSyncEngineInstance();
  const [denial, setDenial] = createSignal<Decision | null>(null);
  const [error, setError] = createSignal<string | null>(null);
  const accept = async (result: MutateResult): Promise<void> => {
    if (result.ok) {
      setError(null);
      setDenial(null);
      return;
    }
    const failure = result.failures[0];
    if (failure?.code === 'CHESS_NO_SEARCH') await sync.refreshQueries();
    const decision = decisionOf(failure);
    if (decision !== undefined) setDenial(decision);
    else setError(failure?.message ?? REFUSED);
    throw new Error(failure?.message ?? REFUSED);
  };
  return { denial, setDenial, error, accept };
}

type Refusals = ReturnType<typeof useRefusals>;

function commandsFor(
  data: MultiplayerData,
  client: ReturnType<typeof useMutationClient>,
  createId: () => string,
  refusals: Refusals
): Commands {
  const send = async <A>(mutation: Mutation<A>, args: A): Promise<void> =>
    refusals.accept(await client.mutate(mutation, args));
  return {
    send,
    spaceId: () => data.spaceId() ?? '',
    requestId: createId,
  };
}

function useMoves(data: MultiplayerData, commands: Commands) {
  const cues = useGameCuePort();
  const [boardSync, setBoardSync] = createSignal(0);
  const [moving, setMoving] = createSignal(false);
  const play = async (uci: string) => {
    const game = data.game();
    if (game === null || moving()) return;
    setMoving(true);
    try {
      await commands.send(playMultiplayerMoveMutation, {
        spaceId: commands.spaceId(),
        gameId: game.id,
        revision: game.revision,
        uci,
        requestId: commands.requestId(),
      });
    } catch {
      cues.play('refused');
    } finally {
      setMoving(false);
      setBoardSync((n) => n + 1);
    }
  };
  return { play, boardSync, moving };
}

function useUnfinishedGamesGate(data: MultiplayerData) {
  const gameSessions = useSpaceRoomSelector(GameSessionsAttr.from);
  const { game: unfinished, isLoading } = useUnfinishedGame();
  const unfinishedDecision = useUnfinishedGamesDecision(() => ({
    multiplayer:
      data.game()?.outcome === 'ongoing' || unfinished()?.kind === 'matched'
        ? 1
        : 0,
    gameSessions:
      gameSessionActiveParticipant(gameSessions(), data.myId()) ||
      unfinished()?.kind === 'custom'
        ? 1
        : 0,
  }));
  return {
    decision: unfinishedDecision,
    isLoading,
    returnInstead: (): UnfinishedGame | null =>
      unfinishedGamesOffer(unfinishedDecision()) === 'seek an opponent'
        ? null
        : unfinished(),
  };
}

type SearchGate = {
  readonly unfinished: ReturnType<typeof useUnfinishedGamesGate>;
  readonly allowance: ReturnType<typeof useMatchedGameToday>;
};

function useSearchCommands(
  data: MultiplayerData,
  commands: Commands,
  refusals: Refusals,
  gate: SearchGate
) {
  const rules = useTurnGames();
  const beginDecision = useDecision(PERMISSION.matchmakingUse);
  const begin = async (timeControl?: string) => {
    const { unfinished, allowance } = gate;
    if (unfinished.isLoading() || allowance.isLoading()) return;
    const decision = [
      beginDecision(),
      unfinished.decision(),
      allowance.decision(),
    ].find((next) => !next.allowed);
    if (decision !== undefined) {
      refusals.setDenial(decision);
      return;
    }
    const matchmaking = rules.capability(data.gameId(), 'matchmaking');
    if (matchmaking === undefined)
      throw new Error('The selected game does not support matchmaking');
    await commands.send(findOpponentMutation, {
      spaceId: commands.spaceId(),
      timeControl:
        timeControl === undefined
          ? defaultMatchChoice(matchmaking)
          : matchmaking.namespace + timeControl,
      requestId: commands.requestId(),
    });
  };
  const stop = () => {
    // The stop mutation's own schema has no spaceId; the space is still sent
    // with every command, so it travels with the search too.
    const args = {
      spaceId: commands.spaceId(),
      searchId: data.search()?.search_id ?? 'no-search',
      requestId: commands.requestId(),
    };
    return commands.send(stopFindingOpponentMutation, args);
  };
  return { begin, stop };
}

function gameCommandsFor(data: MultiplayerData, commands: Commands) {
  const currentGameId = () => data.game()?.id ?? 'no-game';
  const onGame = (mutation: Mutation<GameCommandArgs>) => () =>
    commands.send(mutation, {
      spaceId: commands.spaceId(),
      gameId: currentGameId(),
      requestId: commands.requestId(),
    });
  return {
    chooseSetup: (setup: string) =>
      commands.send(chooseMultiplayerSetupMutation, {
        spaceId: commands.spaceId(),
        gameId: currentGameId(),
        requestId: commands.requestId(),
        setup,
      }),
    newOpponent: onGame(findNewOpponentMutation),
    resign: onGame(resignMultiplayerMutation),
    abort: onGame(abortMultiplayerMutation),
    offerDraw: onGame(offerMultiplayerDrawMutation),
    acceptDraw: onGame(acceptMultiplayerDrawMutation),
    declineDraw: onGame(declineMultiplayerDrawMutation),
    offerRematch: onGame(offerMultiplayerRematchMutation),
    acceptRematch: onGame(acceptMultiplayerRematchMutation),
    declineRematch: onGame(declineMultiplayerRematchMutation),
  };
}

export function useMultiplayerControls(data: MultiplayerData) {
  const client = useMutationClient();
  const createId = useCreateId();
  const unfinished = useUnfinishedGamesGate(data);
  const allowance = useMatchedGameToday();
  const refusals = useRefusals();
  const commands = commandsFor(data, client, createId, refusals);
  return {
    ...useMoves(data, commands),
    ...useSearchCommands(data, commands, refusals, { unfinished, allowance }),
    ...gameCommandsFor(data, commands),
    returnInstead: unfinished.returnInstead,
    matchedGamesLeft: allowance.left,
    loading: () => unfinished.isLoading() || allowance.isLoading(),
    settle: async (gameId: string) => {
      if (!data.participant()) return;
      await client.mutate(settleMultiplayerClockMutation, {
        spaceId: commands.spaceId(),
        gameId,
        requestId: createId(),
      });
    },
    denial: refusals.denial,
    error: refusals.error,
  };
}

export type MultiplayerControlsModel = ReturnType<
  typeof useMultiplayerControls
>;
