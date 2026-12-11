import { abortMultiplayerMutation } from '@libs/game-matchmaking-shared-ts/abort-multiplayer-mutation';
import { chooseMultiplayerSetupMutation } from '@libs/game-matchmaking-shared-ts/choose-multiplayer-setup-mutation';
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
import { multiplayerSideOf } from '@libs/game-matchmaking-shared-ts/multiplayer-roster';
import { resignMultiplayerMutation } from '@libs/game-matchmaking-shared-ts/resign-multiplayer-mutation';
import { settleMultiplayerClockMutation } from '@libs/game-matchmaking-shared-ts/settle-multiplayer-clock-mutation';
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
import { useSpaceMutationControl } from '@libs/spaces-client-ts/use-space-mutation-control';
import { useSpaceRoomSelector } from '@libs/spaces-client-ts/use-space-room-selector';
import { useClock } from '@pkgs/clock-client-ts/solid';
import type { Decision } from '@pkgs/permissions-shared-ts/decision';
import { useSpaceSessionStatus } from '@pkgs/space-ui-client-ts/space-shell';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import {
  useSyncEngine,
  useSyncEngineInstance,
} from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type {
  MutateResult,
  Mutation,
  MutationFailure,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import { useGameCuePort } from '@pkgs/turn-game-client-ts/game-cue-port';
import { useTurnGames } from '@pkgs/turn-game-client-ts/turn-games-context';
import { useCreateId } from '@pkgs/uuid-client-ts/solid';
import { createEffect, createSignal } from 'solid-js';
import {
  type OptimisticCommandPort,
  runOptimisticBegin,
  runOptimisticMove,
  runOptimisticNewOpponent,
  runOptimisticStop,
  sendWithGamePatch,
} from './optimistic-commands';
import type { OptimisticMatchmaking } from './optimistic-matchmaking';
import { useMatchedGameToday } from './use-matched-game-today';
import type { MultiplayerData } from './use-multiplayer-data';
import { type UnfinishedGame, useUnfinishedGame } from './use-unfinished-game';

const REFUSED = 'Multiplayer game could not accept that command.';

type GameCommandArgs = {
  readonly spaceId: string;
  readonly gameId: string;
  readonly requestId: string;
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
  return {
    denial,
    setDenial,
    clearDenial: () => setDenial(null),
    error,
    clearError: () => setError(null),
    accept,
  };
}

type Refusals = ReturnType<typeof useRefusals>;

function useCommands(
  data: MultiplayerData,
  refusals: Refusals,
  optimistic: OptimisticMatchmaking | undefined
): OptimisticCommandPort {
  const client = useMutationClient();
  const createId = useCreateId();
  const sync = useSyncEngine();
  const clock = useClock();
  const session = useSpaceSessionStatus();
  const captureControl = useSpaceMutationControl();
  const send = async <A>(mutation: Mutation<A>, args: A): Promise<void> => {
    if (session?.readOnly)
      throw new Error('Use this device before changing the game.');
    await refusals.accept(await client.mutate(mutation, captureControl(args)));
  };
  return {
    send,
    spaceId: () => data.spaceId() ?? '',
    requestId: createId,
    online: () => sync.status().online,
    now: () => clock.now(),
    refresh: sync.refreshQueries,
    clearError: () => {
      refusals.clearError();
      refusals.clearDenial();
    },
    optimistic,
  };
}

function useMoves(data: MultiplayerData, commands: OptimisticCommandPort) {
  const session = useSpaceSessionStatus();
  const cues = useGameCuePort();
  const rules = useTurnGames();
  const [boardSync, setBoardSync] = createSignal(0);
  const [moving, setMoving] = createSignal(false);
  const play = async (uci: string) => {
    if (session?.readOnly || data.rawGame() === null || moving()) return;
    setMoving(true);
    try {
      const outcome = await runOptimisticMove(data, commands, rules, uci);
      if (!outcome.ok) cues.play('refused');
      if (!outcome.ok || !outcome.optimisticApplied) setBoardSync((n) => n + 1);
    } finally {
      setMoving(false);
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
  commands: OptimisticCommandPort,
  refusals: Refusals,
  gate: SearchGate
) {
  const rules = useTurnGames();
  const beginDecision = useDecision(PERMISSION.matchmakingUse);
  const begin = async (timeControl?: string) => {
    const { unfinished, allowance } = gate;
    if (unfinished.isLoading()) return;
    const decisions = allowance.isLoading()
      ? [beginDecision(), unfinished.decision()]
      : [beginDecision(), unfinished.decision(), allowance.decision()];
    const decision = decisions.find((next) => !next.allowed);
    if (decision !== undefined) {
      refusals.setDenial(decision);
      return;
    }
    const matchmaking = rules.capability(data.gameId(), 'matchmaking');
    if (matchmaking === undefined)
      throw new Error('The selected game does not support matchmaking');
    const qualified =
      timeControl === undefined
        ? defaultMatchChoice(matchmaking)
        : matchmaking.namespace + timeControl;
    await runOptimisticBegin(data, commands, {
      timeControl: qualified,
      requestId: commands.requestId(),
    });
  };
  return { begin, stop: () => runOptimisticStop(data, commands) };
}

function withDrawPatch(
  data: MultiplayerData,
  commands: OptimisticCommandPort,
  kind: 'offer-draw' | 'decline-draw',
  run: () => Promise<void>
): () => Promise<void> {
  return () =>
    sendWithGamePatch(
      commands,
      () => {
        const raw = data.rawGame();
        return raw === null || commands.optimistic === undefined
          ? null
          : commands.optimistic.applyGame({
              kind,
              gameId: raw.id,
              baseRevision: raw.revision,
              actorId: data.myId(),
            });
      },
      run
    );
}

function withRematchPatch(
  data: MultiplayerData,
  commands: OptimisticCommandPort,
  kind: 'offer-rematch' | 'decline-rematch',
  run: () => Promise<void>
): () => Promise<void> {
  return () =>
    sendWithGamePatch(
      commands,
      () => {
        const raw = data.rawGame();
        return raw === null || commands.optimistic === undefined
          ? null
          : commands.optimistic.applyGame({
              kind,
              gameId: raw.id,
              actorId: data.myId(),
            });
      },
      run
    );
}

function chooseSetupCommand(
  data: MultiplayerData,
  commands: OptimisticCommandPort,
  setup: string
): Promise<void> {
  return sendWithGamePatch(
    commands,
    () => {
      const raw = data.rawGame();
      const side = raw === null ? null : multiplayerSideOf(raw, data.myId());
      return raw === null || side === null || commands.optimistic === undefined
        ? null
        : commands.optimistic.applyGame({
            kind: 'setup',
            gameId: raw.id,
            side,
          });
    },
    () =>
      commands.send(chooseMultiplayerSetupMutation, {
        spaceId: commands.spaceId(),
        gameId: data.rawGame()?.id ?? 'no-game',
        requestId: commands.requestId(),
        setup,
      })
  );
}

function gameCommandsFor(
  data: MultiplayerData,
  commands: OptimisticCommandPort
) {
  const onGame = (mutation: Mutation<GameCommandArgs>) => () =>
    commands.send(mutation, {
      spaceId: commands.spaceId(),
      gameId: data.rawGame()?.id ?? 'no-game',
      requestId: commands.requestId(),
    });
  return {
    chooseSetup: (setup: string) => chooseSetupCommand(data, commands, setup),
    newOpponent: () => runOptimisticNewOpponent(data, commands),
    resign: onGame(resignMultiplayerMutation),
    abort: onGame(abortMultiplayerMutation),
    offerDraw: withDrawPatch(
      data,
      commands,
      'offer-draw',
      onGame(offerMultiplayerDrawMutation)
    ),
    acceptDraw: onGame(acceptMultiplayerDrawMutation),
    declineDraw: withDrawPatch(
      data,
      commands,
      'decline-draw',
      onGame(declineMultiplayerDrawMutation)
    ),
    offerRematch: withRematchPatch(
      data,
      commands,
      'offer-rematch',
      onGame(offerMultiplayerRematchMutation)
    ),
    acceptRematch: onGame(acceptMultiplayerRematchMutation),
    declineRematch: withRematchPatch(
      data,
      commands,
      'decline-rematch',
      onGame(declineMultiplayerRematchMutation)
    ),
  };
}

function useRefusalReset(
  data: MultiplayerData,
  refusals: Refusals,
  allowed: () => boolean
): void {
  let prevContext: string | undefined;
  let prevAllowed: boolean | undefined;
  createEffect(
    () =>
      [
        `${data.gameId()}|${data.game()?.id ?? ''}|${data.game()?.outcome ?? ''}|${data.search()?.standing ?? ''}`,
        allowed(),
      ] as const,
    ([context, nowAllowed]) => {
      if (prevContext !== undefined && context !== prevContext) {
        refusals.clearError();
        refusals.clearDenial();
      } else if (prevAllowed === false && nowAllowed) {
        refusals.clearDenial();
      }
      prevContext = context;
      prevAllowed = nowAllowed;
    }
  );
}

export function useMultiplayerControls(
  data: MultiplayerData,
  optimistic?: OptimisticMatchmaking
) {
  const client = useMutationClient();
  const createId = useCreateId();
  const unfinished = useUnfinishedGamesGate(data);
  const allowance = useMatchedGameToday();
  const beginDecision = useDecision(PERMISSION.matchmakingUse);
  const refusals = useRefusals();
  const commands = useCommands(data, refusals, optimistic);
  useRefusalReset(
    data,
    refusals,
    () =>
      beginDecision().allowed &&
      unfinished.decision().allowed &&
      allowance.decision().allowed
  );
  return {
    ...useMoves(data, commands),
    ...useSearchCommands(data, commands, refusals, { unfinished, allowance }),
    ...gameCommandsFor(data, commands),
    returnInstead: unfinished.returnInstead,
    matchedGamesLeft: allowance.left,
    unfinishedLoading: unfinished.isLoading,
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
    clearError: refusals.clearError,
  };
}

export type MultiplayerControlsModel = ReturnType<
  typeof useMultiplayerControls
>;
