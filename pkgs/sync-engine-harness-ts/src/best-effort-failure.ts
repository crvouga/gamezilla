// Best-effort work (a cleanup, a nudge, a restart that may already be up) must
// not fail the scenario, but its failure is recorded rather than dropped.
export function recordBestEffortFailure(step: string, error: unknown): void {
  console.warn(
    `sync-engine harness: best-effort ${step} failed`,
    error instanceof Error ? error.message : String(error)
  );
}
