export const DRIFT_STOP_SIGNALS = ['SIGINT', 'SIGKILL'] as const;

export type DriftStopSignal = (typeof DRIFT_STOP_SIGNALS)[number];
