import type { PuzzlePlayStatus } from './play-attr';
import { PUZZLE_PLAY_STATUS } from './play-attr';

export type PuzzleSessionStartDecision =
  | { readonly kind: 'skip' }
  | { readonly kind: 'acknowledge' }
  | { readonly kind: 'start' };

export type PuzzleSessionStartInput = {
  readonly canDrive?: boolean;
  readonly identityReady: boolean;
  readonly startNonce: number;
  readonly lastStartedNonce: number;
  readonly playGeneration: number;
  readonly readyGeneration: number;
  readonly roomStatus: PuzzlePlayStatus;
  readonly roomPuzzleId: string | null;
  readonly fen: string;
  readonly moves: string;
};

export function shouldDeferPuzzleAttemptPlacement(input: {
  readonly attemptSeed: number;
  readonly placedAttemptSeed: number;
  readonly roomPuzzleId: string | null;
}): boolean {
  return (
    input.attemptSeed !== input.placedAttemptSeed && input.roomPuzzleId !== null
  );
}

function isSessionStartGated(input: PuzzleSessionStartInput): boolean {
  return (
    input.canDrive === false ||
    !input.identityReady ||
    input.startNonce === 0 ||
    input.startNonce === input.lastStartedNonce ||
    input.playGeneration !== input.readyGeneration
  );
}

function decideWhileRoomBusy(
  roomPuzzleId: string | null
): PuzzleSessionStartDecision {
  return roomPuzzleId !== null ? { kind: 'acknowledge' } : { kind: 'skip' };
}

export function decidePuzzleSessionStart(
  input: PuzzleSessionStartInput
): PuzzleSessionStartDecision {
  if (isSessionStartGated(input)) return { kind: 'skip' };
  if (input.roomStatus !== PUZZLE_PLAY_STATUS.idle) {
    return decideWhileRoomBusy(input.roomPuzzleId);
  }
  if (input.fen.length === 0 || input.moves.length === 0) {
    return { kind: 'skip' };
  }
  if (input.roomPuzzleId !== null) return { kind: 'acknowledge' };
  return { kind: 'start' };
}

export type PuzzleHostReclaimInput = {
  readonly canDrive?: boolean;
  readonly memberId: string;
  readonly roomStatus: PuzzlePlayStatus;
  readonly hostIdentity: string | null;
  readonly roomSynced: boolean;
  readonly hostPresent: boolean;
};

export function shouldReclaimPuzzleHost(
  input: PuzzleHostReclaimInput
): boolean {
  if (input.canDrive === false) return false;
  if (input.memberId.length === 0) return false;
  if (input.roomStatus === PUZZLE_PLAY_STATUS.idle) return false;
  if (input.hostIdentity === null || input.hostIdentity === input.memberId) {
    return false;
  }
  if (!input.roomSynced) return false;
  return !input.hostPresent;
}
