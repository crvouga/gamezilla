import type {
  PuzzleChange,
  PuzzleContent,
  PuzzleEvidence,
  PuzzleSolution,
  PuzzleValidation,
} from '@pkgs/turn-game-shared-ts/puzzle-content';
import { z } from 'zod';
import { decodeNumberlinkDefinition } from './numberlink-definition';
import { solveNumberlink } from './numberlink-solver';
import {
  applyNumberlinkAction,
  connectedPairs,
  decodeNumberlinkState,
  encodeNumberlinkState,
  numberlinkComplete,
} from './numberlink-state';
import type {
  NumberlinkDefinition,
  NumberlinkState,
  Validation,
} from './numberlink-types';

const actionSchema = z
  .object({
    pairId: z.string().min(1).max(64),
    cells: z
      .array(z.object({ x: z.number().int(), y: z.number().int() }).strict())
      .max(400),
  })
  .strict();

function createBoardReader(): (
  definition: string
) => Validation<NumberlinkDefinition> {
  let last:
    | { definition: string; checked: Validation<NumberlinkDefinition> }
    | undefined;
  return (definition) => {
    if (last?.definition === definition) return last.checked;
    const checked = decodeNumberlinkDefinition(definition);
    last = { definition, checked };
    return checked;
  };
}

type ProgressMemo = {
  readonly read: (
    board: NumberlinkDefinition,
    state: string
  ) => Validation<NumberlinkState>;
  readonly remember: (
    board: NumberlinkDefinition,
    state: string,
    checked: Validation<NumberlinkState>
  ) => void;
};

function createProgressMemo(): ProgressMemo {
  let last:
    | {
        board: NumberlinkDefinition;
        state: string;
        checked: Validation<NumberlinkState>;
      }
    | undefined;
  return {
    read: (board, state) => {
      if (last?.board === board && last.state === state) return last.checked;
      const checked = decodeNumberlinkState(board, state);
      last = { board, state, checked };
      return checked;
    },
    remember: (board, state, checked) => {
      last = { board, state, checked };
    },
  };
}

const readBoard = createBoardReader();
const progressMemo = createProgressMemo();
const readProgress = progressMemo.read;

function validation<T>(result: Validation<T>): PuzzleValidation {
  return result.valid ? { valid: true } : result;
}

function stateChange(
  definition: NumberlinkDefinition,
  result: Validation<NumberlinkState>
): PuzzleChange {
  if (!result.valid) return { accepted: false, issues: result.issues };
  const state = encodeNumberlinkState(definition, result.value);
  progressMemo.remember(definition, state, result);
  return { accepted: true, state };
}

function invalidAction(): PuzzleChange {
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

function applyReadAction(
  board: NumberlinkDefinition,
  progress: NumberlinkState,
  action: string
): PuzzleChange | undefined {
  const parsed = actionSchema.safeParse(JSON.parse(action));
  if (!parsed.success) return undefined;
  return stateChange(
    board,
    applyNumberlinkAction(board, progress, parsed.data)
  );
}

function apply(
  definition: string,
  state: string,
  action: string
): PuzzleChange {
  const board = readBoard(definition);
  if (!board.valid) return { accepted: false, issues: board.issues };
  const progress = readProgress(board.value, state);
  if (!progress.valid) return { accepted: false, issues: progress.issues };
  try {
    return (
      applyReadAction(board.value, progress.value, action) ?? invalidAction()
    );
  } catch {
    return invalidAction();
  }
}

function solve(definition: string): PuzzleSolution {
  const board = readBoard(definition);
  if (!board.valid) return { status: 'invalid', issues: board.issues };
  const result = solveNumberlink(board.value, { checkUniqueness: true });
  if (result.status !== 'solved') return result;
  return {
    status: 'solved',
    state: encodeNumberlinkState(board.value, result.solution),
    uniqueness: result.uniqueness,
  };
}

function complete(definition: string, state: string): boolean {
  const board = readBoard(definition);
  if (!board.valid) return false;
  const progress = readProgress(board.value, state);
  return progress.valid && numberlinkComplete(board.value, progress.value);
}

function validatePublication(
  definition: string,
  evidence?: PuzzleEvidence
): PuzzleValidation {
  const board = readBoard(definition);
  if (!board.valid) return board;
  if (evidence !== undefined)
    return complete(definition, evidence.state)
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
  const result = solve(definition);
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
            ? 'No solution connects these endpoints under the chosen coverage. Edit the drawing.'
            : 'The search could not prove a solution. Finish a playtest and publish that proof.',
      },
    ],
  };
}

export const numberlinkPuzzleContent: PuzzleContent = {
  rulesVersion: 1,
  history: 'snapshots',
  rules: {
    validateDefinition: (definition) => validation(readBoard(definition)),
    initial: (definition) => {
      const board = readBoard(definition);
      return board.valid
        ? stateChange(board.value, { valid: true, value: { paths: [] } })
        : { accepted: false, issues: board.issues };
    },
    validateState: (definition, state) => {
      const board = readBoard(definition);
      return board.valid ? validation(readProgress(board.value, state)) : board;
    },
    apply,
    complete,
  },
  solver: { solve },
  validatePublication,
  statistics: (definition, state) => {
    const board = readBoard(definition);
    if (!board.valid) return {};
    const progress = readProgress(board.value, state);
    if (!progress.valid) return {};
    return {
      connectedPairs: connectedPairs(board.value, progress.value).length,
      coveredCells: progress.value.paths.reduce(
        (total, path) => total + path.cells.length,
        0
      ),
    };
  },
};
