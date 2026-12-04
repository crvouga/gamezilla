import { shouldDeferPuzzleAttemptPlacement } from './session-start-policy';

export type PuzzlePickState =
  | 'ready'
  | 'loading'
  | 'offline'
  | 'limited'
  | 'empty'
  | 'waiting';

export function resolvePuzzlePickState(args: {
  readonly activePuzzleId: string | null;
  readonly nextPuzzleId: string | null;
  readonly loading: boolean;
  readonly localPuzzleTotal: number;
  readonly online: boolean;
  readonly limitReached: boolean;
}): PuzzlePickState {
  if (args.activePuzzleId !== null) return 'ready';
  if (args.limitReached) return 'limited';
  if (args.nextPuzzleId !== null) return 'loading';
  if (args.localPuzzleTotal === 0 && !args.online) return 'offline';
  if (args.loading) return 'loading';
  return 'empty';
}

export type PuzzlePlacementArgs = {
  readonly active: string | null;
  readonly seed: number;
  readonly nextId: string | null;
  readonly room: string | null;
  readonly nextLoading: boolean;
  readonly placedSeed: number;
  readonly canPick: boolean;
  readonly linked?: string | null | undefined;
  readonly roomResumable?: boolean;
};

function roomToResume(a: PuzzlePlacementArgs): string | null {
  if (a.roomResumable === false || a.room === null) return null;
  return a.room;
}

function placeOnEmptyBoard(a: PuzzlePlacementArgs): PuzzlePlacementDecision {
  if (a.seed !== a.placedSeed && a.room !== null) return { kind: 'none' };
  if (a.seed === 0 && a.room !== null) {
    const resume = roomToResume(a);
    if (resume === null) return { kind: 'none' };
    return { kind: 'place', puzzleId: resume, armStart: false };
  }
  if (a.nextId !== null) {
    return { kind: 'place', puzzleId: a.nextId, armStart: true };
  }
  return { kind: 'none' };
}

export type PuzzlePlacementDecision =
  | { readonly kind: 'none' }
  | {
      readonly kind: 'place';
      readonly puzzleId: string;
      readonly armStart: boolean;
    }
  | { readonly kind: 'drop' };

function decideAsWatcher(a: PuzzlePlacementArgs): PuzzlePlacementDecision {
  if (a.room !== null && a.room !== a.active) {
    return { kind: 'place', puzzleId: a.room, armStart: false };
  }
  if (a.room === null && a.active !== null) {
    return { kind: 'drop' };
  }
  return { kind: 'none' };
}

function linkedPlacement(
  a: PuzzlePlacementArgs
): PuzzlePlacementDecision | null {
  const linked = a.linked ?? null;
  if (linked === null || linked === a.active) return null;
  return { kind: 'place', puzzleId: linked, armStart: true };
}

function resumePlacement(
  a: PuzzlePlacementArgs
): PuzzlePlacementDecision | null {
  const resume = roomToResume(a);
  if (resume === null || resume === a.active) return null;
  return { kind: 'place', puzzleId: resume, armStart: false };
}

function decideNextForActive(a: PuzzlePlacementArgs): PuzzlePlacementDecision {
  if (a.seed === a.placedSeed) return { kind: 'none' };
  if (
    shouldDeferPuzzleAttemptPlacement({
      attemptSeed: a.seed,
      placedAttemptSeed: a.placedSeed,
      roomPuzzleId: a.room,
    })
  ) {
    return { kind: 'none' };
  }
  if (
    shouldDropExhaustedActivePuzzle({
      nextPuzzleId: a.nextId,
      loading: a.nextLoading,
      roomPuzzleId: a.room,
    })
  ) {
    return { kind: 'drop' };
  }
  if (a.nextId === null || a.nextId === a.active) return { kind: 'none' };
  return { kind: 'place', puzzleId: a.nextId, armStart: true };
}

function decideAsPicker(a: PuzzlePlacementArgs): PuzzlePlacementDecision {
  const linked = linkedPlacement(a);
  if (linked !== null) return linked;
  if (a.active === null) return placeOnEmptyBoard(a);
  const resume = resumePlacement(a);
  if (resume !== null) return resume;
  return decideNextForActive(a);
}

export function decidePuzzlePlacement(
  a: PuzzlePlacementArgs
): PuzzlePlacementDecision {
  return a.canPick ? decideAsPicker(a) : decideAsWatcher(a);
}

export function shouldDropExhaustedActivePuzzle(args: {
  readonly nextPuzzleId: string | null;
  readonly loading: boolean;
  readonly roomPuzzleId: string | null;
}): boolean {
  return (
    args.nextPuzzleId === null && !args.loading && args.roomPuzzleId === null
  );
}
