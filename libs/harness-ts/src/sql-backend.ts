export type HarnessSqlBackend = 'mem';

export type HarnessSqlRuntime = 'browser' | 'node';

export const DEFAULT_HARNESS_SQL_BACKEND: HarnessSqlBackend = 'mem';

export function resolveHarnessSqlRuntime(): HarnessSqlRuntime {
  if (
    typeof window !== 'undefined' &&
    typeof document !== 'undefined' &&
    typeof Bun === 'undefined'
  ) {
    return 'browser';
  }
  return 'node';
}

export function resolveHarnessSqlBackend(
  _env?: NodeJS.ProcessEnv | Record<string, string | undefined>
): HarnessSqlBackend {
  return DEFAULT_HARNESS_SQL_BACKEND;
}
