export type HapticKind = 'selection' | 'success' | 'error';

export type HapticsPort = {
  readonly selection: () => void;
  readonly success: () => void;
  readonly error: () => void;
};

export function noopHaptics(): HapticsPort {
  return { selection: () => {}, success: () => {}, error: () => {} };
}

export type RecordingHaptics = HapticsPort & {
  readonly calls: readonly HapticKind[];
  readonly clear: () => void;
};

export function recordHaptics(inner: HapticsPort): RecordingHaptics {
  const calls: HapticKind[] = [];
  return {
    calls,
    clear: () => {
      calls.length = 0;
    },
    selection: () => {
      calls.push('selection');
      inner.selection();
    },
    success: () => {
      calls.push('success');
      inner.success();
    },
    error: () => {
      calls.push('error');
      inner.error();
    },
  };
}

export function createRecordingHaptics(): RecordingHaptics {
  const calls: HapticKind[] = [];
  return {
    calls,
    clear: () => {
      calls.length = 0;
    },
    selection: () => {
      calls.push('selection');
    },
    success: () => {
      calls.push('success');
    },
    error: () => {
      calls.push('error');
    },
  };
}

export const HAPTIC_PATTERNS: Readonly<Record<HapticKind, readonly number[]>> =
  {
    selection: [8],
    success: [20],
    error: [30, 40, 30],
  };

export type Vibrator = {
  readonly vibrate: (pattern: readonly number[]) => boolean;
};

export function createVibrationHaptics(vibrator: Vibrator): HapticsPort {
  const fire = (kind: HapticKind): void => {
    vibrator.vibrate(HAPTIC_PATTERNS[kind]);
  };
  return {
    selection: () => fire('selection'),
    success: () => fire('success'),
    error: () => fire('error'),
  };
}
