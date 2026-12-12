import {
  PUZZLE_PLAY_STATUS,
  type PuzzlePlayStatus,
} from '@libs/game-puzzle-shared-ts/play-attr';
import {
  useModeVisit,
  useShownInMode,
} from '@libs/spaces-client-ts/use-mode-visit';
import { type Accessor, createMemo } from 'solid-js';
import { isFinishedPuzzleStatus } from './use-puzzle-player-handlers';

export function useRoomAttemptKept(args: {
  readonly attempt: Accessor<string | null>;
  readonly status: Accessor<PuzzlePlayStatus>;
  readonly playedHere: Accessor<boolean>;
}): Accessor<boolean> {
  const visit = useModeVisit();
  const roomAttempt = createMemo(() => {
    const id = args.attempt();
    const status = args.status();
    if (id === null || status === PUZZLE_PLAY_STATUS.idle) return null;
    const over = isFinishedPuzzleStatus(status);
    if (over && args.playedHere()) visit.resume(id);
    return { id, over };
  });
  const shown = useShownInMode(
    roomAttempt,
    (room) => room.id,
    (room) => room.over
  );
  return () => shown() !== null && args.playedHere();
}
