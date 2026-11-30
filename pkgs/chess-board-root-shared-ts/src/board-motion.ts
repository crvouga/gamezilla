import type { Accessor } from 'solid-js';

export const DEFAULT_MOVE_DURATION_MS = 150;
export const MAX_SETTLE_DURATION_MS = 90;

export type MotionHandle = {
  readonly cancel: () => void;
  readonly onFinish: (callback: () => void) => void;
};

export type AnimateTransform = (
  element: HTMLElement,
  from: string,
  to: string,
  durationMs: number
) => MotionHandle;

export type BoardMotionEnvironment = {
  readonly animate: AnimateTransform | null;
  readonly prefersReducedMotion: Accessor<boolean>;
  readonly lowEnd: boolean;
  readonly hidden: () => boolean;
  readonly paintedTransform: (element: HTMLElement) => string;
};

export type MotionPolicyInput = {
  readonly enabled: boolean;
  readonly durationMs: number | undefined;
  readonly prefersReducedMotion: boolean;
  readonly lowEnd: boolean;
  readonly canAnimate: boolean;
};

export type MotionPolicy = {
  readonly slides: boolean;
  readonly durationMs: number;
  readonly effects: boolean;
};

const OFF: MotionPolicy = { slides: false, durationMs: 0, effects: false };

export function resolveMotionPolicy(input: MotionPolicyInput): MotionPolicy {
  if (!input.enabled || input.prefersReducedMotion || !input.canAnimate) {
    return OFF;
  }
  if (input.durationMs !== undefined && !Number.isFinite(input.durationMs))
    return OFF;
  const durationMs = Math.max(
    0,
    Math.round(input.durationMs ?? DEFAULT_MOVE_DURATION_MS)
  );
  if (durationMs === 0) return OFF;
  return { slides: true, durationMs, effects: !input.lowEnd };
}

export function settleDurationMs(moveDurationMs: number): number {
  return Math.min(moveDurationMs, MAX_SETTLE_DURATION_MS);
}

type NavigatorHints = {
  readonly hardwareConcurrency?: number;
  readonly deviceMemory?: number;
  readonly connection?: { readonly saveData?: boolean };
};

export function isLowEndDevice(hints: NavigatorHints | undefined): boolean {
  if (hints === undefined) return false;
  if (hints.deviceMemory !== undefined && hints.deviceMemory <= 2) return true;
  if (
    hints.hardwareConcurrency !== undefined &&
    hints.hardwareConcurrency > 0 &&
    hints.hardwareConcurrency <= 2
  ) {
    return true;
  }
  return hints.connection?.saveData === true;
}
