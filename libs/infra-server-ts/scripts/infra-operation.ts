import { boundedOperation } from '@libs/infra-shared-ts/bounded-operation';
import { wallClock, wallTimers } from '@pkgs/clock-shared-ts/wall';
import { writeLine } from './stdout-line';

export function infraOperation<T>(
  label: string,
  run: (signal: AbortSignal) => Promise<T>,
  timeoutMs = 30_000
): Promise<T> {
  return boundedOperation(run, wallClock, wallTimers, {
    label,
    timeoutMs,
    report: (message) => writeLine(`[infra] ${message}`),
  });
}
