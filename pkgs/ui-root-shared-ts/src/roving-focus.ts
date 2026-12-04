export type RovingOrientation = 'horizontal' | 'vertical' | 'both';

export type RovingKeyArgs = {
  readonly key: string;
  readonly current: number;
  readonly disabled: readonly boolean[];
  readonly orientation: RovingOrientation;
  readonly homeEnd?: boolean | undefined;
};

const FORWARD: Readonly<Record<RovingOrientation, readonly string[]>> = {
  horizontal: ['ArrowRight'],
  vertical: ['ArrowDown'],
  both: ['ArrowRight', 'ArrowDown'],
};

const BACKWARD: Readonly<Record<RovingOrientation, readonly string[]>> = {
  horizontal: ['ArrowLeft'],
  vertical: ['ArrowUp'],
  both: ['ArrowLeft', 'ArrowUp'],
};

function stepEnabled(
  disabled: readonly boolean[],
  from: number,
  step: 1 | -1
): number | null {
  const count = disabled.length;
  for (let offset = 1; offset <= count; offset++) {
    const index = (((from + step * offset) % count) + count) % count;
    if (disabled[index] !== true) return index;
  }
  return null;
}

export function firstEnabledIndex(disabled: readonly boolean[]): number | null {
  const index = disabled.findIndex((off) => !off);
  return index < 0 ? null : index;
}

export function lastEnabledIndex(disabled: readonly boolean[]): number | null {
  for (let index = disabled.length - 1; index >= 0; index--) {
    if (disabled[index] !== true) return index;
  }
  return null;
}

function homeEndIndex(
  key: string,
  disabled: readonly boolean[]
): number | null | undefined {
  if (key === 'Home') return firstEnabledIndex(disabled);
  if (key === 'End') return lastEnabledIndex(disabled);
  return undefined;
}

function stepIndex(
  key: string,
  current: number,
  disabled: readonly boolean[],
  orientation: RovingOrientation
): number | null {
  if (FORWARD[orientation].includes(key)) {
    return stepEnabled(disabled, current < 0 ? -1 : current, 1);
  }
  if (BACKWARD[orientation].includes(key)) {
    return stepEnabled(disabled, current < 0 ? 0 : current, -1);
  }
  return null;
}

export function nextRovingIndex(args: RovingKeyArgs): number | null {
  const { key, current, disabled, orientation } = args;
  if (disabled.length === 0) return null;
  const jump = (args.homeEnd ?? true) ? homeEndIndex(key, disabled) : undefined;
  if (jump !== undefined) return jump;
  return stepIndex(key, current, disabled, orientation);
}

export function rovingTabStop(
  selected: number,
  disabled: readonly boolean[]
): number | null {
  if (selected >= 0 && disabled[selected] !== true) return selected;
  return firstEnabledIndex(disabled);
}
