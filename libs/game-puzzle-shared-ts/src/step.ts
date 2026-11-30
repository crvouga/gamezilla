export function prevSolveIdx(
  solveIdx: number,
  firstSolveIdx: 0 | 1 = 1
): number | null {
  if (solveIdx <= firstSolveIdx) return null;
  return solveIdx - 1;
}

export function nextForwardSolveIdx(args: {
  solveIdx: number;
  furthestSolveIdx: number;
  tokensLength: number;
}): number | null {
  const { solveIdx, furthestSolveIdx, tokensLength } = args;
  if (solveIdx >= furthestSolveIdx) return null;
  const next = solveIdx + 1;
  if (next > tokensLength) return null;
  return Math.min(next, furthestSolveIdx);
}

export function resolveSeekSolveIdx(args: {
  solveIdx: number;
  furthestSolveIdx: number;
  targetSolveIdx: number;
  firstSolveIdx?: 0 | 1;
}): number | null {
  const { solveIdx, furthestSolveIdx, targetSolveIdx } = args;
  if (
    targetSolveIdx < (args.firstSolveIdx ?? 1) ||
    targetSolveIdx > furthestSolveIdx
  )
    return null;
  if (targetSolveIdx === solveIdx) return null;
  return targetSolveIdx;
}

export function lineActions(line: string): readonly string[] {
  return line
    .trim()
    .split(/\s+/)
    .filter((action) => action.length > 0);
}

export function lineLength(line: string): number {
  return lineActions(line).length;
}
