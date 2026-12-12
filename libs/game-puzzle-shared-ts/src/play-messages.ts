import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import type { PuzzlePlayStatus } from './play-attr';
import {
  isNonEmptyString,
  isNonNegativeInteger,
  isNullOrNonEmptyString,
  isNullOrNonNegativeInteger,
  isSide,
  isStatus,
} from './play-attr';
import { isCellText } from './recommendations';

function validateStartPayload(
  payload: unknown
): payload is { puzzleId: string; fen: string; moves: string } {
  if (!isPlainRecord(payload)) return false;
  return (
    isNonEmptyString(payload['puzzleId']) &&
    isNonEmptyString(payload['fen']) &&
    isNonEmptyString(payload['moves'])
  );
}

const MAX_ACTION_LENGTH = 64;

function validateSubmitMovePayload(
  payload: unknown
): payload is { uci: string } {
  if (!isPlainRecord(payload)) return false;
  const uci = payload['uci'];
  if (typeof uci !== 'string') return false;
  const t = uci.trim();
  return t.length > 0 && t.length <= MAX_ACTION_LENGTH && !/\s/.test(t);
}

function validateEmptyPayload(
  payload: unknown
): payload is Record<string, never> {
  return isPlainRecord(payload) && Object.keys(payload).length === 0;
}

function hasStartedIdentity(payload: Record<string, unknown>): boolean {
  return (
    isNonEmptyString(payload['puzzleId']) &&
    isNonEmptyString(payload['fen']) &&
    isNonEmptyString(payload['moves']) &&
    isNonEmptyString(payload['hostIdentity']) &&
    isNonEmptyString(payload['attemptId'])
  );
}

function hasStartedProgress(payload: Record<string, unknown>): boolean {
  return (
    isNullOrNonEmptyString(payload['displayFen']) &&
    isSide(payload['orientation']) &&
    isStatus(payload['status']) &&
    isNonNegativeInteger(payload['solveIdx']) &&
    isNonNegativeInteger(payload['startedAtMs'])
  );
}

function validateStartedPayload(payload: unknown): payload is {
  puzzleId: string;
  fen: string;
  moves: string;
  hostIdentity: string;
  displayFen: string | null;
  orientation: GameSide;
  status: PuzzlePlayStatus;
  solveIdx: number;
  startedAtMs: number;
  attemptId: string;
} {
  if (!isPlainRecord(payload)) return false;
  return hasStartedIdentity(payload) && hasStartedProgress(payload);
}

function validateMoveAcceptedPayload(payload: unknown): payload is {
  uci: string;
  san: string;
  displayFen: string;
  solveIdx: number;
  status: PuzzlePlayStatus;
  endedAtMs: number | null;
  moves: string;
} {
  if (!isPlainRecord(payload)) return false;
  return (
    isNonEmptyString(payload['uci']) &&
    isNonEmptyString(payload['moves']) &&
    isNonEmptyString(payload['san']) &&
    isNonEmptyString(payload['displayFen']) &&
    isNonNegativeInteger(payload['solveIdx']) &&
    isStatus(payload['status']) &&
    isNullOrNonNegativeInteger(payload['endedAtMs'])
  );
}

function validateMoveRejectedPayload(payload: unknown): payload is {
  uci: string;
  san: string;
  layoutKey: number;
  wrongToSquare: string;
} {
  if (!isPlainRecord(payload)) return false;
  return (
    isNonEmptyString(payload['uci']) &&
    isNonEmptyString(payload['san']) &&
    isNonNegativeInteger(payload['layoutKey']) &&
    isNonEmptyString(payload['wrongToSquare'])
  );
}

function validateHintRevealedPayload(payload: unknown): payload is {
  fromSquare: string;
  toSquare: string;
  layoutKey: number;
} {
  if (!isPlainRecord(payload)) return false;
  return (
    isNonEmptyString(payload['fromSquare']) &&
    isNonEmptyString(payload['toSquare']) &&
    isNonNegativeInteger(payload['layoutKey'])
  );
}

function validateResetEvtPayload(payload: unknown): payload is {
  displayFen: string | null;
  solveIdx: number;
  furthestSolveIdx: number;
  status: PuzzlePlayStatus;
  layoutKey: number;
  attemptId?: string;
} {
  if (!isPlainRecord(payload)) return false;
  return (
    isNullOrNonEmptyString(payload['displayFen']) &&
    isNonNegativeInteger(payload['solveIdx']) &&
    isNonNegativeInteger(payload['furthestSolveIdx']) &&
    isStatus(payload['status']) &&
    isNonNegativeInteger(payload['layoutKey']) &&
    (payload['attemptId'] === undefined ||
      isNonEmptyString(payload['attemptId']))
  );
}

function validateSteppedPayload(payload: unknown): payload is {
  displayFen: string;
  solveIdx: number;
  status: PuzzlePlayStatus;
  layoutKey: number;
} {
  if (!isPlainRecord(payload)) return false;
  return (
    isNonEmptyString(payload['displayFen']) &&
    isNonNegativeInteger(payload['solveIdx']) &&
    isStatus(payload['status']) &&
    isNonNegativeInteger(payload['layoutKey'])
  );
}

function validateSolutionShownPayload(payload: unknown): payload is {
  displayFen: string;
  solveIdx: number;
  endedAtMs: number;
} {
  if (!isPlainRecord(payload)) return false;
  return (
    isNonEmptyString(payload['displayFen']) &&
    isNonNegativeInteger(payload['solveIdx']) &&
    isNonNegativeInteger(payload['endedAtMs'])
  );
}

function validateSkippedEvtPayload(payload: unknown): payload is {
  endedAtMs: number;
} {
  if (!isPlainRecord(payload)) return false;
  return isNonNegativeInteger(payload['endedAtMs']);
}

function validateRecommendMovePayload(payload: unknown): payload is {
  from: string;
  to: string;
} {
  if (!isPlainRecord(payload)) return false;
  return isCellText(payload['from']) && isCellText(payload['to']);
}

function validateRecommendedPayload(payload: unknown): payload is {
  by: string;
  from: string;
  to: string;
} {
  if (!isPlainRecord(payload)) return false;
  return (
    isNonEmptyString(payload['by']) &&
    isCellText(payload['from']) &&
    isCellText(payload['to'])
  );
}

function validateClearedPayload(payload: unknown): payload is { by: string } {
  if (!isPlainRecord(payload)) return false;
  return isNonEmptyString(payload['by']);
}

export const puzzlePlayCmdNs = createMessageNamespace('chess-puzzle-play-cmd');

export const StartPuzzlePlay = puzzlePlayCmdNs('start', validateStartPayload);

export const SubmitPuzzleMove = puzzlePlayCmdNs(
  'submit-move',
  validateSubmitMovePayload
);

export const ResetPuzzlePlay = puzzlePlayCmdNs('reset', validateEmptyPayload);

export const StepBackPuzzlePlay = puzzlePlayCmdNs(
  'step-back',
  validateEmptyPayload
);

export const StepForwardPuzzlePlay = puzzlePlayCmdNs(
  'step-forward',
  validateEmptyPayload
);

function validateSeekPayload(
  payload: unknown
): payload is { solveIdx: number } {
  if (!isPlainRecord(payload)) return false;
  return isNonNegativeInteger(payload['solveIdx']);
}

export const SeekPuzzlePlay = puzzlePlayCmdNs('seek', validateSeekPayload);

export const ClearPuzzlePlay = puzzlePlayCmdNs('clear', validateEmptyPayload);

export const RequestPuzzleHint = puzzlePlayCmdNs(
  'request-hint',
  validateEmptyPayload
);

export const RevealPuzzleSolution = puzzlePlayCmdNs(
  'reveal-solution',
  validateEmptyPayload
);

export const ReclaimPuzzlePlay = puzzlePlayCmdNs(
  'reclaim',
  validateEmptyPayload
);

export const ShowPuzzleSolution = puzzlePlayCmdNs(
  'show-solution',
  validateEmptyPayload
);

export const SkipPuzzlePlay = puzzlePlayCmdNs('skip', validateEmptyPayload);

export const RecommendPuzzleMove = puzzlePlayCmdNs(
  'recommend-move',
  validateRecommendMovePayload
);

export const ClearPuzzleRecommendation = puzzlePlayCmdNs(
  'clear-recommendation',
  validateEmptyPayload
);

export const puzzlePlayEvtNs = createMessageNamespace('chess-puzzle-play-evt');

export const PuzzlePlayStarted = puzzlePlayEvtNs(
  'started',
  validateStartedPayload
);

export const PuzzlePlayMoveAccepted = puzzlePlayEvtNs(
  'move-accepted',
  validateMoveAcceptedPayload
);

export const PuzzlePlayMoveRejected = puzzlePlayEvtNs(
  'move-rejected',
  validateMoveRejectedPayload
);

export const PuzzlePlayResetEvt = puzzlePlayEvtNs(
  'reset',
  validateResetEvtPayload
);

export const PuzzlePlayStepped = puzzlePlayEvtNs(
  'stepped',
  validateSteppedPayload
);

export const PuzzlePlayCleared = puzzlePlayEvtNs(
  'cleared',
  validateEmptyPayload
);

export const PuzzleHintRevealed = puzzlePlayEvtNs(
  'hint-revealed',
  validateHintRevealedPayload
);

export const PuzzleSolutionRevealed = puzzlePlayEvtNs(
  'solution-revealed',
  validateEmptyPayload
);

function validateHostReclaimedPayload(
  payload: unknown
): payload is { hostIdentity: string } {
  if (!isPlainRecord(payload)) return false;
  return isNonEmptyString(payload['hostIdentity']);
}

export const PuzzleHostReclaimed = puzzlePlayEvtNs(
  'host-reclaimed',
  validateHostReclaimedPayload
);

export const PuzzleSolutionShown = puzzlePlayEvtNs(
  'solution-shown',
  validateSolutionShownPayload
);

export const PuzzlePlaySkipped = puzzlePlayEvtNs(
  'skipped',
  validateSkippedEvtPayload
);

export const PuzzleMoveRecommended = puzzlePlayEvtNs(
  'move-recommended',
  validateRecommendedPayload
);

export const PuzzleRecommendationCleared = puzzlePlayEvtNs(
  'recommendation-cleared',
  validateClearedPayload
);
