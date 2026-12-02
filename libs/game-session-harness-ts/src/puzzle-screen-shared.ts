import { Handles } from '@libs/test-ids-shared-ts/handles';

export const WAIT_MS = 15_000;
export const POLL_MS = 250;
export const INTERACTIVE_MS = 2_500;

export const PUZZLE_BOARD = Handles.chessPuzzleBoard;

export function stripProbe(text: string | null | undefined): string {
  return (text ?? '').replace(/​/g, '').trim();
}
