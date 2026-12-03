export function planReadFailed(status: number): boolean {
  return status !== 0 && status !== 2;
}

const TRANSIENT_PROVIDER_FAILURE = [
  '429 Too Many Requests',
  'Client Error',
  'connection reset',
  'connection refused',
  'i/o timeout',
  'TLS handshake timeout',
  'http2: client connection lost',
  'context deadline exceeded',
  'EOF',
] as const;

export function providerFailureIsTransient(output: string): boolean {
  return TRANSIENT_PROVIDER_FAILURE.some((needle) => output.includes(needle));
}

export function providerRetryWaitMs(output: string): number {
  let waitMs = 1_000;
  if (!output.includes('429 Too Many Requests')) return waitMs;
  for (const match of output.matchAll(
    /try again in (\d+(?:\.\d+)?) seconds/gi
  )) {
    const duration = Math.ceil(Number(match[1]) * 1_000);
    if (!Number.isSafeInteger(duration))
      throw new Error('Provider returned an invalid rate-limit reset duration');
    waitMs = Math.max(waitMs, duration);
  }
  return waitMs;
}

const TRANSIENT_INSTALL_FAILURE = [
  '502 Bad Gateway',
  '503 Service Unavailable',
  '504 Gateway Timeout',
  'could not connect to registry',
] as const;

export function providerInstallIsTransient(output: string): boolean {
  return (
    TRANSIENT_INSTALL_FAILURE.some((needle) => output.includes(needle)) ||
    providerFailureIsTransient(output)
  );
}
