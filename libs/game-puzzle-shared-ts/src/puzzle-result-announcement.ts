import type { PuzzleCompletion } from './completion';
import type { SolveStatus } from './solve-status';

export type PuzzleResultPart =
  | { readonly kind: 'wrong' }
  | { readonly kind: 'solved' }
  | { readonly kind: 'revealed' }
  | { readonly kind: 'skipped' }
  | { readonly kind: 'failed' }
  | {
      readonly kind: 'ratingChange';
      readonly delta: number;
      readonly ratingAfter: number;
    }
  | { readonly kind: 'unrated' };

export type PuzzleResultAnnouncementInput = {
  readonly status: SolveStatus;
  readonly completion: PuzzleCompletion | null;
};

const FINISHED: Partial<Record<SolveStatus, PuzzleResultPart>> = {
  solved: { kind: 'solved' },
  revealed: { kind: 'revealed' },
  skipped: { kind: 'skipped' },
};

export function puzzleResultAnnouncement(
  input: PuzzleResultAnnouncementInput
): readonly PuzzleResultPart[] {
  if (input.status === 'wrong') return [{ kind: 'wrong' }];
  const done = FINISHED[input.status];
  if (done === undefined) return [];
  const completion = input.completion;
  if (completion === null) return [done];
  const heard: PuzzleResultPart[] =
    input.status === 'solved' && completion.outcome === 'failed'
      ? [done, { kind: 'failed' }]
      : [done];
  if (!completion.rated) return [...heard, { kind: 'unrated' }];
  return [
    ...heard,
    {
      kind: 'ratingChange',
      delta: completion.delta,
      ratingAfter: completion.ratingAfter,
    },
  ];
}
