// @io-wall-ok timers

const AFTER_BUN_MS = 1_000;

export function traceTimeout(timeoutMs: number | undefined): {
  readonly signal: AbortSignal | undefined;
  clear(): void;
} {
  if (timeoutMs === undefined) return { signal: undefined, clear: () => {} };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs + AFTER_BUN_MS);
  return { signal: controller.signal, clear: () => clearTimeout(timer) };
}
