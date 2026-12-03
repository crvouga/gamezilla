import type { SolveStatus } from './solve-status';

export type PuzzleStatusKind =
  | 'loading'
  | 'empty'
  | 'offline'
  | 'limited'
  | 'waiting'
  | 'started'
  | 'failed'
  | 'skipped'
  | 'solved';

export function puzzleStatusKindFromState(args: {
  orientation?: 'white' | 'black';
  status: SolveStatus;
}): PuzzleStatusKind {
  switch (args.status) {
    case 'solving':
      return 'started';
    case 'wrong':
    case 'revealed':
      return 'failed';
    case 'skipped':
      return 'skipped';
    case 'solved':
      return 'solved';
    case 'invalid':
      return 'failed';
    default:
      return 'loading';
  }
}
