import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  applyUci,
  hasMateInOne,
  type PositionStatus,
  positionStatus,
} from '@pkgs/chess-rules-shared-ts/moves';
import {
  hangingPieces,
  knightForks,
} from '@pkgs/chess-rules-shared-ts/tactics';
import type { CoachMood } from '@pkgs/turn-game-shared-ts/game-coach';
import type { ObservationFacts, ObservationKind } from './observation-policy';
import { chooseObservation } from './observation-policy';
import {
  type PuzzleObservation,
  puzzleMood,
  puzzleWords,
} from './puzzle-words';

export type CommentaryInput = {
  readonly puzzleId: string;
  readonly fen: string | null;
  readonly status: string;
  readonly attemptFailed: boolean;
  readonly solveIdx: number;
  readonly layoutKey: number;
  readonly wrongUci: string | null;
  readonly hint: 'none' | 'highlight' | 'solution';
  readonly opponentReplying: boolean;
  readonly viewingHistory: boolean;
};
export type PuzzleCommentary = {
  readonly kind: PuzzleObservation;
  readonly mood: CoachMood;
  readonly purpose: string;
  readonly puzzleId: string;
  readonly positionKey: string;
  readonly text: string;
};
const PIECES = {
  k: 'king',
  q: 'queen',
  r: 'rook',
  b: 'bishop',
  n: 'knight',
  p: 'pawn',
} as const;

function chooser(input: CommentaryInput): string {
  return `${input.puzzleId}|${input.solveIdx}|${input.layoutKey}`;
}

type Diagnosis = {
  kind: ObservationKind;
  text: string;
};

function attemptedFen(fen: string, wrongUci: string | null): string | null {
  if (wrongUci === null) return null;
  const attempted = applyUci(fen, wrongUci);
  return attempted.ok === true ? attempted.fen : null;
}

function hangingDiagnosis(
  facts: ObservationFacts,
  after: string | null
): Diagnosis | null {
  const piece = after === null ? undefined : hangingPieces(after)[0];
  if (piece === undefined) return null;
  if (chooseObservation({ ...facts, hanging: true }) !== 'hanging piece')
    return null;
  return {
    kind: 'hanging piece',
    text: `That hangs your ${PIECES[piece.piece]} on ${piece.square}: it can be taken without a recapture.`,
  };
}

function forkDiagnosis(
  facts: ObservationFacts,
  after: string | null
): Diagnosis | null {
  const fork = after === null ? undefined : knightForks(after)[0];
  if (fork === undefined) return null;
  if (chooseObservation({ ...facts, fork: true }) !== 'knight fork')
    return null;
  return {
    kind: 'knight fork',
    text: `That allows a knight fork on ${fork.square}: your ${fork.targets.map((target) => `${PIECES[target.piece]} on ${target.square}`).join(' and ')}.`,
  };
}

function diagnosis(input: CommentaryInput, board: PositionStatus): Diagnosis {
  const fen = present(input.fen, 'input.fen');
  const facts = {
    status: 'wrong',
    check: board.isCheck,
    mate: false,
    hanging: false,
    fork: false,
  } as const;
  if (chooseObservation(facts) === 'check')
    return {
      kind: 'check',
      text: puzzleWords('check', chooser(input)),
    };
  if (
    chooseObservation({ ...facts, mate: hasMateInOne(fen) }) === 'missed mate'
  )
    return {
      kind: 'missed mate',
      text: puzzleWords('missed mate', chooser(input)),
    };
  const after = attemptedFen(fen, input.wrongUci);
  return (
    hangingDiagnosis(facts, after) ??
    forkDiagnosis(facts, after) ?? {
      kind: 'wrong',
      text: puzzleWords('wrong', chooser(input)),
    }
  );
}

function finished(
  input: CommentaryInput,
  board: PositionStatus
): Pick<PuzzleCommentary, 'kind' | 'text'> {
  const kind = board.isCheckmate ? 'checkmate' : 'solved';
  if (input.attemptFailed)
    return {
      kind,
      text: board.isCheckmate
        ? 'Checkmate, though this attempt counts as failed. Try it again from the start.'
        : 'You got there, though this attempt counts as failed. Try it again from the start.',
    };
  return {
    kind,
    text: puzzleWords(kind, chooser(input)),
  };
}

function observation(
  input: CommentaryInput,
  board: PositionStatus
): Pick<PuzzleCommentary, 'kind' | 'text'> {
  if (input.viewingHistory)
    return {
      kind: 'review',
      text: 'You’re looking back. Return to the latest move to play on.',
    };
  if (input.status === 'solving' && input.opponentReplying)
    return {
      kind: input.solveIdx > 1 ? 'progress' : 'ready',
      text:
        input.solveIdx > 1
          ? puzzleWords('watch', chooser(input))
          : 'Watch their move first. Then it’s your turn.',
    };
  if (input.status === 'wrong') return diagnosis(input, board);
  if (input.status === 'solved') return finished(input, board);
  if (input.status === 'revealed')
    return {
      kind: 'revealed',
      text: 'Here’s the answer. Step through it to see why it works.',
    };
  if (input.status === 'skipped')
    return {
      kind: 'skipped',
      text: 'Skipped. Move on when you’re ready.',
    };
  return ongoingObservation(input, board);
}

function ongoingObservation(
  input: CommentaryInput,
  board: PositionStatus
): Pick<PuzzleCommentary, 'kind' | 'text'> {
  if (input.hint !== 'none')
    return {
      kind: 'hint',
      text:
        input.hint === 'highlight'
          ? 'Start with the highlighted piece. Where could it go?'
          : 'Follow the arrow.',
    };
  if (board.isCheck)
    return {
      kind: 'check',
      text: puzzleWords('check', chooser(input)),
    };
  if (input.solveIdx > 1)
    return {
      kind: 'progress',
      text: puzzleWords('progress', chooser(input)),
    };
  return {
    kind: 'ready',
    text: puzzleWords('ready', chooser(input)),
  };
}

export function puzzleCommentary(
  input: CommentaryInput
): PuzzleCommentary | null {
  if (input.status === 'loading' || input.status === 'idle') return null;
  const board = input.fen === null ? null : positionStatus(input.fen);
  const result =
    board === null || input.status === 'invalid'
      ? {
          kind: 'unavailable' as const,
          text: 'This puzzle can’t be played. Move on to another one.',
        }
      : observation(input, board);
  const purpose = input.status === 'solving' ? 'ready' : input.status;
  return {
    ...result,
    mood:
      input.status === 'solved' && input.attemptFailed
        ? 'kind'
        : puzzleMood(result.kind),
    purpose,
    puzzleId: input.puzzleId,
    positionKey: [
      input.puzzleId,
      input.fen,
      input.status,
      input.attemptFailed,
      input.solveIdx,
      input.layoutKey,
      input.wrongUci,
      input.hint,
      input.opponentReplying,
      input.viewingHistory,
    ].join('|'),
  };
}
