import { createLogger } from '@pkgs/logger-shared-ts/logger';

export type FireAndForgetOptions = {
  readonly now: () => number;
};

export function fireAndForget(
  promise: Promise<unknown>,
  context: Record<string, unknown>,
  options: FireAndForgetOptions
): void {
  const log = createLogger({ name: 'fire-and-forget', now: options.now });
  promise.catch((err: unknown) => {
    log.error('unhandled rejection', {
      ...context,
      error: err instanceof Error ? err.message : String(err),
    });
  });
}
