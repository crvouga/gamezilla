import { createLogger } from '@pkgs/logger-shared-ts/logger';

export type BestEffortFailures = (what: string, error: unknown) => void;

function failureText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function bestEffortFailures(now: () => number): BestEffortFailures {
  const logger = createLogger({ name: 'product-harness', now });
  return (what, error) => {
    logger.warn(`${what} failed; the harness continues`, {
      error: failureText(error),
    });
  };
}
