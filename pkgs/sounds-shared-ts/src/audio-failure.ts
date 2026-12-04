export function recordAudioFailure(operation: string, error: unknown): void {
  console.warn(`sounds: ${operation} failed`, error);
}
