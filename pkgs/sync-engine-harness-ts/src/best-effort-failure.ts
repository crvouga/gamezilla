export function recordBestEffortFailure(step: string, error: unknown): void {
  console.warn(
    `sync-engine harness: best-effort ${step} failed`,
    error instanceof Error ? error.message : String(error)
  );
}
