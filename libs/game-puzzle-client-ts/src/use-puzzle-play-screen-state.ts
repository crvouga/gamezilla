import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { widenPuzzleFeedConfig } from '@libs/game-puzzle-shared-ts/feed-config';
import type { PuzzlePickState } from '@libs/game-puzzle-shared-ts/pick-state';
import {
  decidePuzzlePlacement,
  resolvePuzzlePickState,
} from '@libs/game-puzzle-shared-ts/pick-state';
import {
  PUZZLE_PLAY_STATUS,
  PuzzlePlayAttr,
  type PuzzlePlayStatus,
} from '@libs/game-puzzle-shared-ts/play-attr';
import { ClearPuzzlePlay } from '@libs/game-puzzle-shared-ts/play-messages';
import { LINKED_PUZZLE_PARAM } from '@libs/game-puzzle-shared-ts/puzzle-link';
import { useUnlock } from '@libs/permissions-client-ts/unlock';
import { useGameScreen } from '@libs/spaces-client-ts/use-game-screen';
import {
  useSpaceRoomDispatch,
  useSpaceRoomSelector,
} from '@libs/spaces-client-ts/use-space-room-selector';
import type { Decision } from '@pkgs/permissions-shared-ts/decision';
import { RoomMetaAttr } from '@pkgs/room-root-client-ts/room-meta';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import {
  useLocalSearchParams,
  usePathname,
  useRouter,
} from '@pkgs/ui-root-client-ts/app-router';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  type Setter,
  untrack,
} from 'solid-js';
import { usePuzzleFeedState } from './puzzle-feed-context';
import type { PuzzleTestLoadingStatusProps } from './puzzle-test-loading-status';
import { useNextPuzzleId } from './use-next-puzzle-id';
import { usePuzzleAttemptMemory } from './use-puzzle-attempt-memory';
import { usePuzzleFeedConfig } from './use-puzzle-feed-config';
import { isFinishedPuzzleStatus } from './use-puzzle-player-handlers';
import {
  useIsPuzzleAlreadyRated,
  usePuzzleRatingEvents,
} from './use-puzzle-rating-events';
import { usePuzzleResultRecorded } from './use-puzzle-result-recorded';
import { useIsPuzzleDriver } from './use-puzzle-space-role';
import type { RatedStartGate } from './use-rated-start-gate';
import { useRatedStartGate } from './use-rated-start-gate';

export type PuzzlePlayScreenModel = {
  backToRoot: () => void;
  activePuzzleId: Accessor<string | null>;
  pickState: Accessor<PuzzlePickState>;
  isSpectator: Accessor<boolean>;
  attemptSeed: Accessor<number>;
  readyGeneration: Accessor<number>;
  startNonce: Accessor<number>;
  onRequestNext: () => void;
  reselectActivePuzzleFromFeed: () => void;
  includeAllPuzzles: () => void;
  testLoadingStatus: Accessor<PuzzleTestLoadingStatusProps>;
  startDenial: Accessor<Decision | null>;
};

type PuzzlePlacement = {
  activePuzzleId: Accessor<string | null>;
  attemptSeed: Accessor<number>;
  readyGeneration: Accessor<number>;
  startNonce: Accessor<number>;
  onRequestNext: () => void;
  requestLinked: (puzzleId: string, over: boolean) => void;
  linkedDenied: Accessor<boolean>;
  next: ReturnType<typeof useNextPuzzleId>;
};

type PlacementCommit = {
  readonly seed: number;
  readonly decision: ReturnType<typeof decidePuzzlePlacement>;
  readonly gatedSeedRef: { current: number | null };
  readonly placedAttemptRef: { current: number };
  readonly alreadyRated: (puzzleId: string) => boolean;
  readonly gate: RatedStartGate;
  readonly attemptSeed: Accessor<number>;
  readonly linked: Accessor<string | null>;
  readonly setLinked: (puzzleId: string | null) => void;
  readonly setLinkedDenied: (denied: boolean) => void;
  readonly setActivePuzzleId: (puzzleId: string | null) => void;
  readonly commitAttempt: (seed: number, armStart: boolean) => void;
  readonly clearRoomPuzzle: () => void;
};

function applyPlacement(args: PlacementCommit): void {
  const { decision, seed } = args;
  if (decision.kind === 'place' && decision.armStart) {
    if (args.gatedSeedRef.current === seed) return;
    args.gatedSeedRef.current = seed;
    const start = untrack(() => args.alreadyRated(decision.puzzleId))
      ? Promise.resolve(true)
      : args.gate.start(decision.puzzleId);
    void start.then((allowed) => {
      if (args.attemptSeed() !== seed) return;
      const wasLinked = decision.puzzleId === untrack(args.linked);
      if (wasLinked) args.setLinked(null);
      args.setLinkedDenied(wasLinked && !allowed);
      if (allowed) {
        args.setActivePuzzleId(decision.puzzleId);
        args.commitAttempt(seed, true);
        return;
      }
      args.placedAttemptRef.current = seed;
      args.setActivePuzzleId(null);
      args.clearRoomPuzzle();
    });
    return;
  }
  if (decision.kind === 'place') {
    args.setActivePuzzleId(decision.puzzleId);
    args.commitAttempt(seed, false);
    return;
  }
  if (decision.kind === 'drop') {
    args.setActivePuzzleId(null);
    args.placedAttemptRef.current = seed;
  }
}

type PuzzlePlacementInput = {
  myId: Accessor<string>;
  roomPuzzleId: Accessor<string | null>;
  roomResumable: Accessor<boolean>;
  roomReady: Accessor<boolean>;
  roomFinished: Accessor<boolean>;
  seenAttempt: Accessor<boolean>;
  poolReady: Accessor<boolean>;
  canPick: Accessor<boolean>;
  gate: RatedStartGate;
  clearRoomPuzzle: () => void;
};

type PlacementFacts = Omit<
  Parameters<typeof decidePuzzlePlacement>[0],
  'placedSeed'
>;
type PlacementBoard = Omit<PlacementCommit, 'seed' | 'decision'>;

function placementFacts(
  args: PuzzlePlacementInput,
  state: {
    recordReady: Accessor<boolean>;
    active: Accessor<string | null>;
    seed: Accessor<number>;
    next: ReturnType<typeof useNextPuzzleId>;
    linked: Accessor<string | null>;
    ratingsLoading: Accessor<boolean>;
  }
): PlacementFacts | null {
  if (!args.roomReady() || state.ratingsLoading()) return null;
  if (args.roomFinished() && !args.seenAttempt() && !state.recordReady())
    return null;
  return {
    active: state.active(),
    seed: state.seed(),
    nextId: state.next.puzzleId(),
    room: args.roomPuzzleId(),
    nextLoading: state.next.loading(),
    canPick: args.canPick(),
    linked: state.linked(),
    roomResumable: args.roomResumable(),
  };
}

function placeFrom(facts: PlacementFacts, board: PlacementBoard): void {
  applyPlacement({
    ...board,
    seed: facts.seed,
    decision: decidePuzzlePlacement({
      ...facts,
      placedSeed: board.placedAttemptRef.current,
    }),
  });
}

function useAdvanceFinishedPuzzle(
  args: PuzzlePlacementInput,
  state: {
    activePuzzleId: Accessor<string | null>;
    attemptSeed: Accessor<number>;
    recorded: Accessor<boolean>;
    setAvoidFinishedId: Setter<string | null>;
    setAttemptSeed: Setter<number>;
  }
): void {
  createEffect(
    () => {
      if (
        !args.roomReady() ||
        !state.recorded() ||
        !args.canPick() ||
        !args.roomFinished() ||
        args.seenAttempt()
      )
        return null;
      if (state.activePuzzleId() !== null || state.attemptSeed() !== 0)
        return null;
      return args.roomPuzzleId();
    },
    (finished) => {
      if (finished === null) return;
      state.setAvoidFinishedId(finished);
      untrack(args.clearRoomPuzzle);
      state.setAttemptSeed((seed) => seed + 1);
    }
  );
}

function createLinkedPuzzleRequest(state: {
  activePuzzleId: Accessor<string | null>;
  setActivePuzzleId: Setter<string | null>;
  setLinked: Setter<string | null>;
  setAttemptSeed: Setter<number>;
  clearRoomPuzzle: () => void;
}): PuzzlePlacement['requestLinked'] {
  return (puzzleId, over) => {
    const onBoard = untrack(state.activePuzzleId) === puzzleId;
    if (onBoard && !over) return;
    state.clearRoomPuzzle();
    if (onBoard) state.setActivePuzzleId(null);
    state.setLinked(puzzleId);
    state.setAttemptSeed((seed) => seed + 1);
  };
}

function useAlreadyRatedPuzzle(): {
  readonly alreadyRated: (puzzleId: string) => boolean;
  readonly isLoading: Accessor<boolean>;
} {
  const { events, isLoading } = usePuzzleRatingEvents();
  return {
    alreadyRated: (puzzleId) =>
      events().some((event) => event.puzzleId === puzzleId),
    isLoading,
  };
}

function usePuzzlePlacement(args: PuzzlePlacementInput): PuzzlePlacement {
  const [activePuzzleId, setActivePuzzleId] = createSignal<string | null>(null);
  const [linked, setLinked] = createSignal<string | null>(null);
  const [avoidFinishedId, setAvoidFinishedId] = createSignal<string | null>(
    null
  );
  const { alreadyRated, isLoading: ratingsLoading } = useAlreadyRatedPuzzle();
  const resultRecord = usePuzzleResultRecorded(args.roomPuzzleId);
  const [linkedDenied, setLinkedDenied] = createSignal(false);
  const [attemptSeed, setAttemptSeed] = createSignal(0);
  const [readyGeneration, setReadyGeneration] = createSignal(0);
  const [startNonce, setStartNonce] = createSignal(0);
  const placedAttemptRef: { current: number } = { current: 0 };
  const gatedSeedRef: { current: number | null } = { current: null };

  const commitAttempt = (seed: number, armStart: boolean): void => {
    placedAttemptRef.current = seed;
    setReadyGeneration(seed);
    if (armStart) setStartNonce((n) => n + 1);
  };

  const next = useNextPuzzleId({
    currentPuzzleId: () =>
      activePuzzleId() ?? args.roomPuzzleId() ?? avoidFinishedId(),
    seed: () => `${args.myId()}-${attemptSeed()}`,
    poolReady: args.poolReady,
  });

  useAdvanceFinishedPuzzle(args, {
    activePuzzleId,
    attemptSeed,
    recorded: resultRecord.recorded,
    setAvoidFinishedId,
    setAttemptSeed,
  });

  const board: PlacementBoard = {
    gatedSeedRef,
    placedAttemptRef,
    alreadyRated,
    gate: args.gate,
    attemptSeed,
    linked,
    setLinked,
    setLinkedDenied,
    setActivePuzzleId,
    commitAttempt,
    clearRoomPuzzle: args.clearRoomPuzzle,
  };
  createEffect(
    () =>
      placementFacts(args, {
        recordReady: resultRecord.ready,
        active: activePuzzleId,
        seed: attemptSeed,
        next,
        linked,
        ratingsLoading,
      }),
    (facts) => {
      if (facts !== null) untrack(() => placeFrom(facts, board));
    }
  );

  return {
    activePuzzleId,
    attemptSeed,
    readyGeneration,
    startNonce,
    onRequestNext: () => setAttemptSeed((s) => s + 1),
    requestLinked: createLinkedPuzzleRequest({
      activePuzzleId,
      setActivePuzzleId,
      setLinked,
      setAttemptSeed,
      clearRoomPuzzle: args.clearRoomPuzzle,
    }),
    linkedDenied,
    next,
  };
}

function useUnlockDeniedLink(args: {
  linkedDenied: Accessor<boolean>;
  denial: Accessor<Decision | null>;
}): void {
  const unlock = useUnlock();
  createEffect(
    () => (args.linkedDenied() ? args.denial() : null),
    (denial) => {
      if (denial !== null) untrack(() => unlock.run(denial));
    }
  );
}

function useLinkedPuzzleRequest(args: {
  canPick: Accessor<boolean>;
  activePuzzleId: Accessor<string | null>;
  roomStatus: Accessor<PuzzlePlayStatus>;
  requestLinked: (puzzleId: string, over: boolean) => void;
}): void {
  const params = useLocalSearchParams<{ puzzle?: string | undefined }>();
  const pathname = usePathname();
  const router = useRouter();
  const requested = { current: null as string | null };
  createEffect(
    () => {
      const linked = params()[LINKED_PUZZLE_PARAM];
      if (linked === undefined || linked.length === 0 || !args.canPick())
        return null;
      return {
        linked,
        placed:
          args.activePuzzleId() === linked &&
          args.roomStatus() !== PUZZLE_PLAY_STATUS.idle,
      };
    },
    (request) => {
      if (request === null) return;
      if (requested.current !== request.linked) {
        requested.current = request.linked;
        const over = untrack(() => isFinishedPuzzleStatus(args.roomStatus()));
        untrack(() => args.requestLinked(request.linked, over));
        if (over) return;
      }
      if (request.placed) untrack(() => router.replace(pathname()));
    }
  );
}

function useLinkedPuzzles(args: {
  canPick: Accessor<boolean>;
  placement: PuzzlePlacement;
  denial: Accessor<Decision | null>;
}): void {
  const roomStatus = useSpaceRoomSelector(PuzzlePlayAttr.status.from);
  useUnlockDeniedLink({
    linkedDenied: args.placement.linkedDenied,
    denial: args.denial,
  });
  useLinkedPuzzleRequest({
    canPick: args.canPick,
    activePuzzleId: args.placement.activePuzzleId,
    roomStatus,
    requestLinked: args.placement.requestLinked,
  });
}

function useDriverPlacement(
  myId: Accessor<string>,
  poolReady: Accessor<boolean>
): {
  canPick: Accessor<boolean>;
  gate: RatedStartGate;
  placement: PuzzlePlacement;
} {
  const dispatch = useSpaceRoomDispatch();
  const canPick = useIsPuzzleDriver();
  const roomPuzzleId = useSpaceRoomSelector(PuzzlePlayAttr.puzzleId.from);
  const roomStatus = useSpaceRoomSelector(PuzzlePlayAttr.status.from);
  const roomSynced = useSpaceRoomSelector(RoomMetaAttr.isSynced.from);
  const { status: syncStatus } = useSyncEngine();
  const memory = usePuzzleAttemptMemory();
  const roomResumable = createMemo(
    () => roomStatus() !== PUZZLE_PLAY_STATUS.idle
  );
  const requestNextRef: { current: () => void } = { current: () => {} };
  const gate = useRatedStartGate(() => requestNextRef.current());
  const placement = usePuzzlePlacement({
    myId,
    roomPuzzleId,
    roomResumable,
    roomReady: () =>
      memory.ready() &&
      (roomSynced() ||
        roomStatus() !== PUZZLE_PLAY_STATUS.idle ||
        !syncStatus().online),
    roomFinished: () => isFinishedPuzzleStatus(roomStatus()),
    seenAttempt: memory.seen,
    poolReady,
    canPick,
    gate,
    clearRoomPuzzle: () => dispatch(ClearPuzzlePlay({})),
  });
  requestNextRef.current = placement.onRequestNext;
  return { canPick, gate, placement };
}

export function usePuzzlePlayScreenState(): PuzzlePlayScreenModel {
  const myId = useMyId();
  const dispatch = useSpaceRoomDispatch();
  const gameScreen = useGameScreen();
  const { status: syncStatus } = useSyncEngine();
  const { poolReady } = usePuzzleFeedState();
  const [, setFeedConfig] = usePuzzleFeedConfig();
  const { canPick, gate, placement } = useDriverPlacement(myId, poolReady);
  useLinkedPuzzles({ canPick, placement, denial: gate.denial });
  const { next } = placement;

  const backToRoot = (): void => {
    gameScreen.showChoices();
  };

  const pickState = createMemo<PuzzlePickState>(() => {
    if (!canPick()) {
      return placement.activePuzzleId() === null ? 'waiting' : 'ready';
    }
    return resolvePuzzlePickState({
      activePuzzleId: placement.activePuzzleId(),
      nextPuzzleId: next.puzzleId(),
      loading: next.loading(),
      localPuzzleTotal: next.localPuzzleTotal(),
      online: syncStatus().online,
      limitReached: canPick() && gate.denial() !== null,
    });
  });

  const reselectActivePuzzleFromFeed = (): void => {
    dispatch(ClearPuzzlePlay({}));
    placement.onRequestNext();
  };

  const includeAllPuzzles = (): void => {
    setFeedConfig(widenPuzzleFeedConfig);
    reselectActivePuzzleFromFeed();
  };

  const alreadyRated = useIsPuzzleAlreadyRated(
    () => placement.activePuzzleId() ?? ''
  ).rated;
  const testLoadingStatus = createMemo<PuzzleTestLoadingStatusProps>(() => ({
    myId: myId(),
    nextId: next.puzzleId(),
    activePuzzleId: placement.activePuzzleId(),
    pickState: pickState(),
    bandedCount: next.bandedCount(),
    fallbackCount: next.fallbackCount(),
    poolReady: poolReady(),
    loading: next.loading(),
    halfWindow: next.halfWindow(),
    source: next.source(),
    rated: !alreadyRated(),
  }));

  return {
    backToRoot,
    activePuzzleId: placement.activePuzzleId,
    pickState,
    isSpectator: createMemo(
      () => !canPick() && placement.activePuzzleId() !== null
    ),
    attemptSeed: placement.attemptSeed,
    readyGeneration: placement.readyGeneration,
    startNonce: placement.startNonce,
    onRequestNext: placement.onRequestNext,
    reselectActivePuzzleFromFeed,
    includeAllPuzzles,
    testLoadingStatus,
    startDenial: gate.denial,
  };
}
