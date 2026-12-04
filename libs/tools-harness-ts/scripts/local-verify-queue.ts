export type VerifyLease = {
  tryAcquire(): boolean;
  close(): void;
};

export type LocalVerifyQueuePorts = {
  readonly openLease: () => VerifyLease;
  readonly sleep: (signal: AbortSignal) => Promise<void>;
  readonly signal: AbortSignal;
  readonly queued: () => void;
};

const MAX_QUEUE_POLLS = 86_400;

async function waitForLease(
  lease: VerifyLease,
  ports: LocalVerifyQueuePorts
): Promise<void> {
  let announced = false;
  for (let poll = 0; poll < MAX_QUEUE_POLLS; poll++) {
    if (!announced) {
      ports.queued();
      announced = true;
    }
    await ports.sleep(ports.signal);
    ports.signal.throwIfAborted();
    if (lease.tryAcquire()) return;
  }
  throw new Error('local verification queue wait exceeded its poll bound');
}

export async function withLocalVerifySlot<T>(
  work: () => Promise<T>,
  ports: LocalVerifyQueuePorts
): Promise<T> {
  ports.signal.throwIfAborted();
  const lease = ports.openLease();
  try {
    if (!lease.tryAcquire()) await waitForLease(lease, ports);
    ports.signal.throwIfAborted();
    return await work();
  } finally {
    lease.close();
  }
}

export function localVerifyEnv(source: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return {
    ...source,
    VERIFY_TIME_LIMITS: source['VERIFY_TIME_LIMITS']?.trim() || 'off',
    TURBO_CONCURRENCY: source['TURBO_CONCURRENCY']?.trim() || '1',
    VERIFY_CACHE_CONCURRENCY: source['VERIFY_CACHE_CONCURRENCY']?.trim() || '1',
    VERIFY_TEST_CONCURRENCY: source['VERIFY_TEST_CONCURRENCY']?.trim() || '1',
    MODEL_VERIFY_CONCURRENCY: source['MODEL_VERIFY_CONCURRENCY']?.trim() || '1',
    VERIFY_SOLVER_SLOTS: source['VERIFY_SOLVER_SLOTS']?.trim() || '1',
  };
}
