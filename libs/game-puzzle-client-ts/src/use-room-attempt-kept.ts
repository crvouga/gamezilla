import {
  PUZZLE_PLAY_STATUS,
  type PuzzlePlayStatus,
} from '@libs/game-puzzle-shared-ts/play-attr';
import { useShownInMode } from '@libs/spaces-client-ts/use-mode-visit';
import { type Accessor, createMemo } from 'solid-js';
import { isFinishedPuzzleStatus } from './use-puzzle-player-handlers';

export function useRoomAttemptKept(args: {
  readonly attempt: Accessor<string | null>;
  readonly status: Accessor<PuzzlePlayStatus>;
  readonly playedHere: Accessor<boolean>;
}): Accessor<boolean> {
  const roomAttempt = createMemo(() => {
    const id = args.attempt();
    const status = args.status();
    if (id === null || status === PUZZLE_PLAY_STATUS.idle) return null;
    return { id, over: isFinishedPuzzleStatus(status) };
  });
  const shown = useShownInMode(
    roomAttempt,
    (room) => room.id,
    (room) => room.over,
    args.playedHere
  );
  return () => shown() !== null && args.playedHere();
}
