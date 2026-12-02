import type { Logger } from '@pkgs/logger-shared-ts/logger';

export type Disconnectable = { readonly disconnect: () => Promise<void> };

export type ClientSlot<C extends Disconnectable> = { client: C | null };

export function recordCleanupFailure(
  logger: Logger,
  step: string,
  error: unknown
): void {
  logger.warn(`SQL owner cleanup: ${step} failed`, {
    error: error instanceof Error ? error.message : String(error),
  });
}

// Best-effort: a client that fails to disconnect is still dropped from the slot,
// and the failure is recorded through the logger rather than silently swallowed.
export async function disconnectSlot<C extends Disconnectable>(
  slot: ClientSlot<C>,
  logger: Logger
): Promise<void> {
  const current = slot.client;
  if (current === null) return;
  try {
    await current.disconnect();
  } catch (error: unknown) {
    recordCleanupFailure(logger, 'disconnect', error);
  }
  slot.client = null;
}
