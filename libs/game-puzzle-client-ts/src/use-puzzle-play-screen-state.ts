import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { widenPuzzleFeedConfig } from '@libs/game-puzzle-shared-ts/feed-config';
import type { PuzzlePickState } from '@libs/game-puzzle-shared-ts/pick-state';
import { resolvePuzzlePickState } from '@libs/game-puzzle-shared-ts/pick-state';
import { PuzzlePlayAttr } from '@libs/game-puzzle-shared-ts/play-attr';
import { useVisitedGameScreen } from '@libs/spaces-client-ts/use-game-screen';
import { useSpaceRoomSelector } from '@libs/spaces-client-ts/use-space-room-selector';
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

export type PuzzlePlayScreenModel = {
  activePuzzleId: Accessor<string | null>;
  pickState: Accessor<PuzzlePickState>;
  attemptSeed: Accessor<number>;
  readyGeneration: Accessor<number>;
  startNonce: Accessor<number>;
  onRequestNext: () => void;
  start: () => void;
  leavePlay: () => void;
  includeAllPuzzles: () => void;
  testLoadingStatus: Accessor<PuzzleTestLoadingStatusProps>;
  startDenial: Accessor<Decision | null>;
};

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
  const gameScreen = useVisitedGameScreen();
  const { status: syncStatus } = useSyncEngine();
  const { poolReady } = usePuzzleFeedState();
  const [, setFeedConfig] = usePuzzleFeedConfig();
  const roomPuzzleId = useSpaceRoomSelector(PuzzlePlayAttr.puzzleId.from);
  const { canPick, gate, placement, clearRoomPuzzle } = useDriverPlacement(
    myId,
    poolReady
  );
  useLinkedPuzzles({ canPick, placement, denial: gate.denial });
  const next = placement.next;

  const pickState = createMemo<PuzzlePickState>(() => {
    if (!canPick()) return 'waiting';
    return resolvePuzzlePickState({
      nextPuzzleId: next.puzzleId(),
      loading: next.loading(),
      localPuzzleTotal: next.localPuzzleTotal(),
      online: syncStatus().online,
      limitReached: gate.denial() !== null,
    });
  });

  const start = (): void => {
    if (roomPuzzleId() !== null) clearRoomPuzzle();
    placement.onRequestNext();
  };

  const leavePlay = (): void => {
    if (!canPick()) return gameScreen.backFromBoard(true);
    clearRoomPuzzle();
    placement.stop();
  };

  const alreadyRated = useIsPuzzleAlreadyRated(
    () => placement.activePuzzleId() ?? ''
  ).rated;

  return {
    activePuzzleId: placement.activePuzzleId,
    pickState,
    attemptSeed: placement.attemptSeed,
    readyGeneration: placement.readyGeneration,
    startNonce: placement.startNonce,
    onRequestNext: placement.onRequestNext,
    start,
    leavePlay,
    includeAllPuzzles: () => setFeedConfig(widenPuzzleFeedConfig),
    testLoadingStatus: createTestLoadingStatus({
      myId,
      placement,
      pickState,
      poolReady,
      alreadyRated,
    }),
    startDenial: gate.denial,
  };
}
