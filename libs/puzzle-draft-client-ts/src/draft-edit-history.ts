export type DraftEditHistory = {
  readonly current: string;
  readonly earlier: readonly string[];
  readonly undone: readonly string[];
};

export type DraftEditDirection = 'undo' | 'redo';

export const DRAFT_EDIT_HISTORY_LIMIT = 50;

export function recordDraftEdit(
  history: DraftEditHistory | undefined,
  from: string,
  to: string
): DraftEditHistory {
  if (from === to) return history ?? { current: to, earlier: [], undone: [] };
  const earlier = history?.current === from ? history.earlier : [];
  return {
    current: to,
    earlier: [...earlier, from].slice(-DRAFT_EDIT_HISTORY_LIMIT),
    undone: [],
  };
}

export function draftEditChoices(
  history: DraftEditHistory | undefined,
  working: string
): { readonly undo: boolean; readonly redo: boolean } {
  const known = history?.current === working;
  return {
    undo: known && (history?.earlier.length ?? 0) > 0,
    redo: known && (history?.undone.length ?? 0) > 0,
  };
}

export function draftEditTarget(
  history: DraftEditHistory | undefined,
  working: string,
  direction: DraftEditDirection
): string | null {
  if (history?.current !== working) return null;
  return (
    (direction === 'undo' ? history.earlier : history.undone).at(-1) ?? null
  );
}

export function steppedDraftEdit(
  history: DraftEditHistory | undefined,
  direction: DraftEditDirection,
  copy: string
): DraftEditHistory | undefined {
  if (history === undefined) return undefined;
  return direction === 'undo'
    ? {
        current: copy,
        earlier: history.earlier.slice(0, -1),
        undone: [...history.undone, history.current],
      }
    : {
        current: copy,
        earlier: [...history.earlier, history.current],
        undone: history.undone.slice(0, -1),
      };
}
