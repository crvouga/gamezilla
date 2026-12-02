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
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import { useTurnGames } from '@pkgs/turn-game-client-ts/turn-games-context';
import { useCreateId } from '@pkgs/uuid-client-ts/solid';
import { type Accessor, createSignal } from 'solid-js';
import { refusalDecisionOf } from './refusal-decision';
import { useMatchedGameToday } from './use-matched-game-today';
import type { MultiplayerData } from './use-multiplayer-data';
import { type UnfinishedGame, useUnfinishedGame } from './use-unfinished-game';

const REFUSED = 'Multiplayer game could not accept that command.';

class CommandRefusal extends Error {}

type MutationIds = {
  readonly spaceId: string;
  readonly requestId: string;
};

type Run = <A>(
  mutation: Mutation<A>,
  build: (ids: MutationIds) => A
) => Promise<void>;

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
    const decision = refusalDecisionOf(failure?.meta);
    if (decision !== undefined) setDenial(decision);
    else setError(failure?.message ?? REFUSED);
    throw new CommandRefusal(failure?.message ?? REFUSED);
  };
  return { denial, setDenial, error, setError, accept };
}

type Refusals = ReturnType<typeof useRefusals>;

function useRun(
  data: MultiplayerData,
  client: ReturnType<typeof useMutationClient>,
  createId: ReturnType<typeof useCreateId>,
  refusals: Refusals
): Run {
  return async (mutation, build) =>
    refusals.accept(
      await client.mutate(
        mutation,
        build({ spaceId: data.spaceId() ?? '', requestId: createId() })
      )
    );
}

function useMoves(data: MultiplayerData, run: Run, refusals: Refusals) {
  const [boardSync, setBoardSync] = createSignal(0);
  const [moving, setMoving] = createSignal(false);
  const play = async (uci: string) => {
    const game = data.game();
    if (game === null || moving()) return;
    setMoving(true);
    try {
      await run(playMultiplayerMoveMutation, (ids) => ({
        ...ids,
        gameId: game.id,
        revision: game.revision,
        uci,
      }));
    } catch (failure) {
      if (!(failure instanceof CommandRefusal)) refusals.setError(REFUSED);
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

type UnfinishedGate = ReturnType<typeof useUnfinishedGamesGate>;
type MatchedAllowance = ReturnType<typeof useMatchedGameToday>;

function useBeginMatch(args: {
  readonly data: MultiplayerData;
  readonly run: Run;
  readonly refusals: Refusals;
  readonly beginDecision: Accessor<Decision>;
  readonly unfinished: UnfinishedGate;
  readonly allowance: MatchedAllowance;
}): (timeControl?: string) => Promise<void> {
  const rules = useTurnGames();
  const { data, run, refusals, beginDecision, unfinished, allowance } = args;
  return async (timeControl) => {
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
    await run(findOpponentMutation, (ids) => ({
      ...ids,
      timeControl:
        timeControl === undefined
          ? defaultMatchChoice(matchmaking)
          : matchmaking.namespace + timeControl,
    }));
  };
}

function gameCommand(
  data: MultiplayerData,
  run: Run,
  mutation: Mutation<{ gameId: string; requestId: string }>
): () => Promise<void> {
  return () =>
    run(mutation, (ids) => ({
      ...ids,
      gameId: data.game()?.id ?? 'no-game',
    }));
}

function settleGame(
  data: MultiplayerData,
  client: ReturnType<typeof useMutationClient>,
  createId: ReturnType<typeof useCreateId>
): (gameId: string) => Promise<void> {
  return async (gameId) => {
    if (!data.participant()) return;
    await client.mutate(settleMultiplayerClockMutation, {
      spaceId: data.spaceId() ?? '',
      gameId,
      requestId: createId(),
    });
  };
}

export function useMultiplayerControls(data: MultiplayerData) {
  const client = useMutationClient();
  const createId = useCreateId();
  const beginDecision = useDecision(PERMISSION.matchmakingUse);
  const unfinished = useUnfinishedGamesGate(data);
  const allowance = useMatchedGameToday();
  const refusals = useRefusals();
  const run = useRun(data, client, createId, refusals);
  const onGame = (mutation: Mutation<{ gameId: string; requestId: string }>) =>
    gameCommand(data, run, mutation);
  return {
    ...useMoves(data, run, refusals),
    returnInstead: unfinished.returnInstead,
    matchedGamesLeft: allowance.left,
    loading: () => unfinished.isLoading() || allowance.isLoading(),
    begin: useBeginMatch({
      data,
      run,
      refusals,
      beginDecision,
      unfinished,
      allowance,
    }),
    stop: () =>
      run(stopFindingOpponentMutation, (ids) => ({
        ...ids,
        searchId: data.search()?.search_id ?? 'no-search',
      })),
    chooseSetup: (setup: string) =>
      run(chooseMultiplayerSetupMutation, (ids) => ({
        ...ids,
        gameId: data.game()?.id ?? 'no-game',
        setup,
      })),
    newOpponent: onGame(findNewOpponentMutation),
    resign: onGame(resignMultiplayerMutation),
    abort: onGame(abortMultiplayerMutation),
    offerDraw: onGame(offerMultiplayerDrawMutation),
    acceptDraw: onGame(acceptMultiplayerDrawMutation),
    declineDraw: onGame(declineMultiplayerDrawMutation),
    offerRematch: onGame(offerMultiplayerRematchMutation),
    acceptRematch: onGame(acceptMultiplayerRematchMutation),
    declineRematch: onGame(declineMultiplayerRematchMutation),
    settle: settleGame(data, client, createId),
    denial: refusals.denial,
    error: refusals.error,
  };
}

export type MultiplayerControlsModel = ReturnType<
  typeof useMultiplayerControls
>;
