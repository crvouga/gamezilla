// @io-wall-ok timers
import type { ClientEnv } from '@libs/app-env-client-ts/client-env';
import { createInMemoryClientPorts } from '@libs/app-root-client-ts/in-memory-client-ports';

export function harnessFramePort(
  clock: ClientEnv['clock'],
  timers: ClientEnv['timers']
): ClientEnv['frame'] {
  if (
    typeof globalThis.requestAnimationFrame === 'function' &&
    typeof globalThis.cancelAnimationFrame === 'function'
  ) {
    return {
      request: (cb) => globalThis.requestAnimationFrame(cb),
      cancel: (handle) => globalThis.cancelAnimationFrame(handle),
    };
  }
  return createInMemoryClientPorts({ clock, timers }).frame;
}
