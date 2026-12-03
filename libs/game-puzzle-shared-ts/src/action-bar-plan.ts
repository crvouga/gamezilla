import type { PuzzlePlayStatus } from '@libs/game-puzzle-shared-ts/play-attr';

export type ActionBarSolveStatus = 'loading' | PuzzlePlayStatus;
export type ActionBarHintStage = 'none' | 'highlight' | 'solution';

export type PuzzleActionBarPlanInput = {
  status: ActionBarSolveStatus;
  hintStage: ActionBarHintStage;
  canGoForward: boolean;
};

export type PuzzleActionBarSlot =
  | {
      id: 'hint';
      type: 'action';
      hintLabel: 'hint' | 'solution';
      disabled: boolean;
    }
  | {
      id: 'solution';
      type: 'action';
      disabled: boolean;
    }
  | {
      id: 'skip';
      type: 'action';
      disabled: boolean;
    }
  | {
      id: 'retry';
      type: 'action';
      disabled: boolean;
    }
  | {
      id: 'retry';
      type: 'button';
      intent: 'danger';
    }
  | {
      id: 'next';
      type: 'button';
      intent: 'primary';
    };

function hintSlot(
  p: PuzzleActionBarPlanInput
): Extract<PuzzleActionBarSlot, { id: 'hint' }> {
  const baseDisabled = p.status !== 'solving' || p.canGoForward;
  return {
    id: 'hint',
    type: 'action',
    hintLabel: p.hintStage === 'none' ? 'hint' : 'solution',
    disabled: baseDisabled,
  };
}

function skipSlot(disabled: boolean): PuzzleActionBarSlot {
  return { id: 'skip', type: 'action', disabled };
}

function solvingSlots(p: PuzzleActionBarPlanInput): PuzzleActionBarSlot[] {
  return [hintSlot(p), skipSlot(p.status === 'loading')];
}

function wrongSlots(): PuzzleActionBarSlot[] {
  return [
    { id: 'solution', type: 'action', disabled: false },
    {
      id: 'retry',
      type: 'button',
      intent: 'danger',
    },
    skipSlot(false),
  ];
}

function overSlots(): PuzzleActionBarSlot[] {
  return [
    { id: 'next', type: 'button', intent: 'primary' },
    { id: 'retry', type: 'action', disabled: false },
  ];
}

export function buildPuzzleActionBarPlan(
  p: PuzzleActionBarPlanInput
): PuzzleActionBarSlot[] {
  if (p.status === 'wrong') return wrongSlots();
  if (
    p.status === 'revealed' ||
    p.status === 'solved' ||
    p.status === 'skipped'
  )
    return overSlots();
  return solvingSlots(p);
}
