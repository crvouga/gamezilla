import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';

export type PollWall = { readonly clock: Clock; readonly timers: Timers };

export async function pollUntil<Result>(
  wall: PollWall,
  options: { readonly timeoutMs: number; readonly intervalMs: number },
  check: () => Promise<Result | undefined>
): Promise<Result | null> {
  const deadline = wall.clock.now() + options.timeoutMs;
  const attempts = Math.ceil(options.timeoutMs / options.intervalMs) + 1;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (wall.clock.now() >= deadline) return null;
    const result = await check();
    if (result !== undefined) return result;
    await new Promise<void>((resolve) =>
      wall.timers.setTimeout(resolve, options.intervalMs)
    );
  }
  return null;
}
