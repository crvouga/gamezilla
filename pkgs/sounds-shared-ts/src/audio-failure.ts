// Best-effort audio work (warming, pausing, stopping, seeking) must never take
// the page down, but a swallowed failure is invisible when debugging. Every such
// failure is recorded here with the operation that failed.
export function recordAudioFailure(operation: string, error: unknown): void {
  console.warn(`sounds: ${operation} failed`, error);
}
