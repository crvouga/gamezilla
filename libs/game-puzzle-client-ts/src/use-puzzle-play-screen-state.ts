import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { widenPuzzleFeedConfig } from '@libs/game-puzzle-shared-ts/feed-config';
import type { PuzzlePickState } from '@libs/game-puzzle-shared-ts/pick-state';
import { resolvePuzzlePickState } from '@libs/game-puzzle-shared-ts/pick-state';
import { ClearPuzzlePlay } from '@libs/game-puzzle-shared-ts/play-messages';
import { useGameScreen } from '@libs/spaces-client-ts/use-game-screen';
import { useSpaceRoomDispatch } from '@libs/spaces-client-ts/use-space-room-selector';
import type { Decision } from '@pkgs/permissions-shared-ts/decision';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { Accessor } from 'solid-js';
import { createMemo } from 'solid-js';
import { usePuzzleFeedState } from './puzzle-feed-context';
import type { PuzzleTestLoadingStatusProps } from './puzzle-test-loading-status';
import { usePuzzleFeedConfig } from './use-puzzle-feed-config';
import {
  type PuzzlePlacement,
  useDriverPlacement,
  useLinkedPuzzles,
} from './use-puzzle-placement';
import { useIsPuzzleAlreadyRated } from './use-puzzle-rating-events';
import type { RatedStartGate } from './use-rated-start-gate';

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

function createPickState(args: {
  canPick: Accessor<boolean>;
  placement: PuzzlePlacement;
  gate: RatedStartGate;
  online: Accessor<boolean>;
}): Accessor<PuzzlePickState> {
  const { canPick, placement, gate, online } = args;
  const next = placement.next;
  return createMemo<PuzzlePickState>(() => {
    if (!canPick()) {
      return placement.activePuzzleId() === null ? 'waiting' : 'ready';
    }
    return resolvePuzzlePickState({
      activePuzzleId: placement.activePuzzleId(),
      nextPuzzleId: next.puzzleId(),
      loading: next.loading(),
      localPuzzleTotal: next.localPuzzleTotal(),
      online: online(),
      limitReached: canPick() && gate.denial() !== null,
    });
  });
}

function createTestLoadingStatus(args: {
  myId: Accessor<string>;
  placement: PuzzlePlacement;
  pickState: Accessor<PuzzlePickState>;
  poolReady: Accessor<boolean>;
  alreadyRated: Accessor<boolean>;
}): Accessor<PuzzleTestLoadingStatusProps> {
  const { myId, placement, pickState, poolReady, alreadyRated } = args;
  const next = placement.next;
  return createMemo<PuzzleTestLoadingStatusProps>(() => ({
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

  const backToRoot = (): void => {
    gameScreen.showChoices();
  };

  const pickState = createPickState({
    canPick,
    placement,
    gate,
    online: () => syncStatus().online,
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
  const testLoadingStatus = createTestLoadingStatus({
    myId,
    placement,
    pickState,
    poolReady,
    alreadyRated,
  });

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
