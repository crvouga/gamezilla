import type {
  PuzzleChange,
  PuzzleContent,
  PuzzleEvidence,
  PuzzleSolution,
  PuzzleValidation,
} from '@pkgs/turn-game-shared-ts/puzzle-content';
import { parseNumberlinkAction } from './numberlink-action';
import { decodeNumberlinkDefinition } from './numberlink-definition';
import { solveNumberlink } from './numberlink-solver';
import {
  applyNumberlinkAction,
  connectedPairs,
  decodeNumberlinkState,
  encodeNumberlinkState,
  numberlinkComplete,
} from './numberlink-state';
import {
  type Cell,
  cellKey,
  type NumberlinkDefinition,
  type NumberlinkPath,
  type NumberlinkState,
  type Validation,
} from './numberlink-types';

interface NumberlinkMemo {
  board(definition: string): Validation<NumberlinkDefinition>;
  progress(
    board: NumberlinkDefinition,
    state: string
  ): Validation<NumberlinkState>;
  rememberProgress(
    board: NumberlinkDefinition,
    state: string,
    checked: Validation<NumberlinkState>
  ): void;
}

function createNumberlinkMemo(): NumberlinkMemo {
  let lastBoard:
    | { definition: string; checked: Validation<NumberlinkDefinition> }
    | undefined;
  let lastProgress:
    | {
        board: NumberlinkDefinition;
        state: string;
        checked: Validation<NumberlinkState>;
      }
    | undefined;
  return {
    board(definition) {
      if (lastBoard?.definition === definition) return lastBoard.checked;
      const checked = decodeNumberlinkDefinition(definition);
      lastBoard = { definition, checked };
      return checked;
    },
    progress(board, state) {
      if (lastProgress?.board === board && lastProgress.state === state)
        return lastProgress.checked;
      const checked = decodeNumberlinkState(board, state);
      lastProgress = { board, state, checked };
      return checked;
    },
    rememberProgress(board, state, checked) {
      lastProgress = { board, state, checked };
    },
  };
}

function validation<T>(result: Validation<T>): PuzzleValidation {
  return result.valid ? { valid: true } : result;
}

function stateChange(
  memo: NumberlinkMemo,
  definition: NumberlinkDefinition,
  result: Validation<NumberlinkState>
): PuzzleChange {
  if (!result.valid) return { accepted: false, issues: result.issues };
  const state = encodeNumberlinkState(definition, result.value);
  memo.rememberProgress(definition, state, result);
  return { accepted: true, state };
}

function apply(
  memo: NumberlinkMemo,
  definition: string,
  state: string,
  action: string
): PuzzleChange {
  const board = memo.board(definition);
  if (!board.valid) return { accepted: false, issues: board.issues };
  const progress = memo.progress(board.value, state);
  if (!progress.valid) return { accepted: false, issues: progress.issues };
  const played = parseNumberlinkAction(action);
  if (played !== null)
    return stateChange(
      memo,
      board.value,
      applyNumberlinkAction(board.value, progress.value, played)
    );
  return {
    accepted: false,
    issues: [
      {
        code: 'invalid_action',
        message: 'This path cannot be read. Draw the path again.',
      },
    ],
  };
}

function solve(memo: NumberlinkMemo, definition: string): PuzzleSolution {
  const board = memo.board(definition);
  if (!board.valid) return { status: 'invalid', issues: board.issues };
  const result = solveNumberlink(board.value, { checkUniqueness: true });
  if (result.status !== 'solved') return result;
  return {
    status: 'solved',
    state: encodeNumberlinkState(board.value, result.solution),
    uniqueness: result.uniqueness,
  };
}

function samePath(a: readonly Cell[], b: readonly Cell[]): boolean {
  const forward = a.map(cellKey).join('|');
  const drawn = b.map(cellKey);
  return forward === drawn.join('|') || forward === drawn.reverse().join('|');
}

function hint(
  memo: NumberlinkMemo,
  definition: string,
  state: string
): string | null {
  const board = memo.board(definition);
  if (!board.valid) return null;
  const progress = memo.progress(board.value, state);
  if (!progress.valid) return null;
  const result = solveNumberlink(board.value);
  if (result.status !== 'solved') return null;
  const next = result.solution.paths.find((path: NumberlinkPath) => {
    const drawn = progress.value.paths.find(
      (entry) => entry.pairId === path.pairId
    );
    return drawn === undefined || !samePath(drawn.cells, path.cells);
  });
  return next === undefined
    ? null
    : JSON.stringify({ pairId: next.pairId, cells: next.cells });
}

function complete(
  memo: NumberlinkMemo,
  definition: string,
  state: string
): boolean {
  const board = memo.board(definition);
  if (!board.valid) return false;
  const progress = memo.progress(board.value, state);
  return progress.valid && numberlinkComplete(board.value, progress.value);
}

function validatePublication(
  memo: NumberlinkMemo,
  definition: string,
  evidence?: PuzzleEvidence
): PuzzleValidation {
  const board = memo.board(definition);
  if (!board.valid) return board;
  if (evidence !== undefined)
    return complete(memo, definition, evidence.state)
      ? { valid: true }
      : {
          valid: false,
          issues: [
            {
              code: 'invalid_solution',
              message:
                'Finish a valid playtest before publishing this drawing.',
            },
          ],
        };
  const result = solve(memo, definition);
  if (result.status === 'solved') return { valid: true };
  if (result.status === 'invalid')
    return { valid: false, issues: result.issues };
  return {
    valid: false,
    issues: [
      {
        code: result.status,
        message:
          result.status === 'unsolvable'
            ? 'No solution connects these endpoints and covers every cell. Edit the drawing.'
            : 'The search could not prove a solution. Finish a playtest and publish that proof.',
      },
    ],
  };
}

function statistics(
  memo: NumberlinkMemo,
  definition: string,
  state: string
): Record<string, number> {
  const board = memo.board(definition);
  if (!board.valid) return {};
  const progress = memo.progress(board.value, state);
  if (!progress.valid) return {};
  return {
    connectedPairs: connectedPairs(board.value, progress.value).length,
    coveredCells: progress.value.paths.reduce(
      (total, path) => total + path.cells.length,
      0
    ),
  };
}

function createNumberlinkPuzzleContent(): PuzzleContent {
  const memo = createNumberlinkMemo();
  return {
    rulesVersion: 1,
    history: 'snapshots',
    rules: {
      validateDefinition: (definition) => validation(memo.board(definition)),
      initial: (definition) => {
        const board = memo.board(definition);
        return board.valid
          ? stateChange(memo, board.value, {
              valid: true,
              value: { paths: [] },
            })
          : { accepted: false, issues: board.issues };
      },
      validateState: (definition, state) => {
        const board = memo.board(definition);
        return board.valid
          ? validation(memo.progress(board.value, state))
          : board;
      },
      apply: (definition, state, action) =>
        apply(memo, definition, state, action),
      complete: (definition, state) => complete(memo, definition, state),
    },
    solver: { solve: (definition) => solve(memo, definition) },
    hint: (definition, state) => hint(memo, definition, state),
    validatePublication: (definition, evidence) =>
      validatePublication(memo, definition, evidence),
    statistics: (definition, state) => statistics(memo, definition, state),
  };
}

export const numberlinkPuzzleContent: PuzzleContent =
  createNumberlinkPuzzleContent();
