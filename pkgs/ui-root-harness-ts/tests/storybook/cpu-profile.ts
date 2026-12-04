export type CpuProfileNode = {
  readonly id: number;
  readonly callFrame: {
    readonly functionName: string;
    readonly url: string;
    readonly lineNumber: number;
    readonly columnNumber: number;
  };
};

export type CpuProfile = {
  readonly nodes: readonly CpuProfileNode[];
  readonly samples: readonly number[];
  readonly timeDeltas: readonly number[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number';
}

function numbersOf(value: unknown, field: string): readonly number[] {
  if (!Array.isArray(value) || !value.every(isNumber))
    throw new Error(`CPU profile ${field} is not a list of numbers`);
  return value;
}

function callFrameOf(value: unknown): CpuProfileNode['callFrame'] {
  if (!isRecord(value)) throw new Error('CPU profile call frame is malformed');
  const { functionName, url, lineNumber, columnNumber } = value;
  if (
    typeof functionName !== 'string' ||
    typeof url !== 'string' ||
    !isNumber(lineNumber) ||
    !isNumber(columnNumber)
  )
    throw new Error('CPU profile call frame is malformed');
  return { functionName, url, lineNumber, columnNumber };
}

function nodeOf(value: unknown): CpuProfileNode {
  if (!isRecord(value)) throw new Error('CPU profile node is malformed');
  const { id, callFrame } = value;
  if (!isNumber(id)) throw new Error('CPU profile node is malformed');
  return { id, callFrame: callFrameOf(callFrame) };
}

export function cpuProfileOf(stopped: unknown): CpuProfile {
  const profile = isRecord(stopped) ? stopped['profile'] : undefined;
  if (!isRecord(profile) || !Array.isArray(profile['nodes']))
    throw new Error('Profiler.stop returned no CPU profile');
  return {
    nodes: profile['nodes'].map(nodeOf),
    samples: numbersOf(profile['samples'], 'samples'),
    timeDeltas: numbersOf(profile['timeDeltas'], 'timeDeltas'),
  };
}
