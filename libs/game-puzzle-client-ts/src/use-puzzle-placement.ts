import { decidePuzzlePlacement } from '@libs/game-puzzle-shared-ts/pick-state';
import {
  PUZZLE_PLAY_STATUS,
  PuzzlePlayAttr,
  type PuzzlePlayStatus,
} from '@libs/game-puzzle-shared-ts/play-attr';
import { ClearPuzzlePlay } from '@libs/game-puzzle-shared-ts/play-messages';
import { PuzzleResultAttr } from '@libs/game-puzzle-shared-ts/play-result';
import { LINKED_PUZZLE_PARAM } from '@libs/game-puzzle-shared-ts/puzzle-link';
import { useUnlock } from '@libs/permissions-client-ts/unlock';
import {
  useSpaceRoomDispatch,
  useSpaceRoomSelector,
} from '@libs/spaces-client-ts/use-space-room-selector';
import type { Decision } from '@pkgs/permissions-shared-ts/decision';
import {useSpaceRoomStatusField} from '@libs/spaces-client-ts/use-space-room-selector';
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
import { useNextPuzzleId } from './use-next-puzzle-id';
import { usePuzzleAttemptMemory } from './use-puzzle-attempt-memory';
import { isFinishedPuzzleStatus } from './use-puzzle-player-handlers';
import { usePuzzleRatingEvents } from './use-puzzle-rating-events';
import { usePuzzleResultRecorded } from './use-puzzle-result-recorded';
import { useIsPuzzleDriver } from './use-puzzle-space-role';
import type { RatedStartGate } from './use-rated-start-gate';
import { useRatedStartGate } from './use-rated-start-gate';
import { useRoomAttemptKept } from './use-room-attempt-kept';

export type PuzzlePlacement = {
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

type FinishedRoomState = {
  readonly recorded: Accessor<boolean>;
  readonly activePuzzleId: Accessor<string | null>;
  readonly attemptSeed: Accessor<number>;
};

function finishedRoomBehind(
  args: PuzzlePlacementInput,
  state: FinishedRoomState
): boolean {
  const kept = args.seenAttempt();
  return (
    !kept &&
    args.roomReady() &&
    state.recorded() &&
    args.canPick() &&
    args.roomFinished() &&
    state.activePuzzleId() === null &&
    state.attemptSeed() === 0
  );
}

function placementFacts(
  args: PuzzlePlacementInput,
  state: FinishedRoomState & {
    recordReady: Accessor<boolean>;
    next: ReturnType<typeof useNextPuzzleId>;
    linked: Accessor<string | null>;
    ratingsLoading: Accessor<boolean>;
  }
): PlacementFacts | null {
  if (!args.roomReady() || state.ratingsLoading()) return null;
  if (args.roomFinished() && !args.seenAttempt() && !state.recordReady())
    return null;
  if (finishedRoomBehind(args, state)) return null;
  return {
    active: state.activePuzzleId(),
    seed: state.attemptSeed(),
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
  state: FinishedRoomState & {
    setAvoidFinishedId: Setter<string | null>;
    setAttemptSeed: Setter<number>;
  }
): void {
  createEffect(
    () => (finishedRoomBehind(args, state) ? args.roomPuzzleId() : null),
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

type PlacementCycleState = {
  readonly recorded: Accessor<boolean>;
  readonly recordReady: Accessor<boolean>;
  readonly activePuzzleId: Accessor<string | null>;
  readonly attemptSeed: Accessor<number>;
  readonly setAttemptSeed: Setter<number>;
  readonly setAvoidFinishedId: Setter<string | null>;
  readonly next: ReturnType<typeof useNextPuzzleId>;
  readonly linked: Accessor<string | null>;
  readonly ratingsLoading: Accessor<boolean>;
};

function usePlacementCycle(
  args: PuzzlePlacementInput,
  state: PlacementCycleState,
  board: PlacementBoard
): void {
  useAdvanceFinishedPuzzle(args, {
    activePuzzleId: state.activePuzzleId,
    attemptSeed: state.attemptSeed,
    recorded: state.recorded,
    setAvoidFinishedId: state.setAvoidFinishedId,
    setAttemptSeed: state.setAttemptSeed,
  });
  createEffect(
    () =>
      placementFacts(args, {
        recorded: state.recorded,
        recordReady: state.recordReady,
        activePuzzleId: state.activePuzzleId,
        attemptSeed: state.attemptSeed,
        next: state.next,
        linked: state.linked,
        ratingsLoading: state.ratingsLoading,
      }),
    (facts) => {
      if (facts !== null) untrack(() => placeFrom(facts, board));
    }
  );
}

type PlacementBoardState = {
  readonly alreadyRated: (puzzleId: string) => boolean;
  readonly attemptSeed: Accessor<number>;
  readonly linked: Accessor<string | null>;
  readonly setLinked: Setter<string | null>;
  readonly setLinkedDenied: Setter<boolean>;
  readonly setActivePuzzleId: Setter<string | null>;
  readonly setReadyGeneration: Setter<number>;
  readonly setStartNonce: Setter<number>;
};

function createPlacementBoard(
  args: PuzzlePlacementInput,
  state: PlacementBoardState
): PlacementBoard {
  const placedAttemptRef: { current: number } = { current: 0 };
  const gatedSeedRef: { current: number | null } = { current: null };
  const commitAttempt = (seed: number, armStart: boolean): void => {
    placedAttemptRef.current = seed;
    state.setReadyGeneration(seed);
    if (armStart) state.setStartNonce((n) => n + 1);
  };
  return {
    gatedSeedRef,
    placedAttemptRef,
    alreadyRated: state.alreadyRated,
    gate: args.gate,
    attemptSeed: state.attemptSeed,
    linked: state.linked,
    setLinked: state.setLinked,
    setLinkedDenied: state.setLinkedDenied,
    setActivePuzzleId: state.setActivePuzzleId,
    commitAttempt,
    clearRoomPuzzle: args.clearRoomPuzzle,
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
  const next = useNextPuzzleId({
    currentPuzzleId: () =>
      activePuzzleId() ?? args.roomPuzzleId() ?? avoidFinishedId(),
    seed: () => `${args.myId()}-${attemptSeed()}`,
    poolReady: args.poolReady,
  });

  const board = createPlacementBoard(args, {
    alreadyRated,
    attemptSeed,
    linked,
    setLinked,
    setLinkedDenied,
    setActivePuzzleId,
    setReadyGeneration,
    setStartNonce,
  });
  usePlacementCycle(
    args,
    {
      recorded: resultRecord.recorded,
      recordReady: resultRecord.ready,
      activePuzzleId,
      attemptSeed,
      setAttemptSeed,
      setAvoidFinishedId,
      next,
      linked,
      ratingsLoading,
    },
    board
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
  const requested: { current: string | null } = { current: null };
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

export function useLinkedPuzzles(args: {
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

export function useDriverPlacement(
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
  const roomSynced = useSpaceRoomStatusField('isSynced');
  const { status: syncStatus } = useSyncEngine();
  const memory = usePuzzleAttemptMemory();
  const roomAttempt = useSpaceRoomSelector(PuzzleResultAttr.attempt.from);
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
    seenAttempt: useRoomAttemptKept({
      attempt: roomAttempt,
      status: roomStatus,
      playedHere: memory.seen,
    }),
    poolReady,
    canPick,
    gate,
    clearRoomPuzzle: () => dispatch(ClearPuzzlePlay({})),
  });
  requestNextRef.current = placement.onRequestNext;
  return { canPick, gate, placement };
}
