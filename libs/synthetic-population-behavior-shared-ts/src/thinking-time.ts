import { present } from '@pkgs/assert-root-shared-ts/present';
import type { Random } from '@pkgs/uuid-shared-ts/create-id';

export const THINKING_TIME_BOUNDS = { minMs: 2_000, maxMs: 20_000 } as const;

const SECOND_MS = 1000;
const JITTER_MS = 400;

export function drawThinkingMs(
  bounds: { readonly minMs: number; readonly maxMs: number },
  previousMs: number | null,
  random: Random
): number {
  const shortest = THINKING_TIME_BOUNDS.minMs / SECOND_MS;
  const longest = THINKING_TIME_BOUNDS.maxMs / SECOND_MS - 1;
  const low = Math.min(
    longest,
    Math.max(shortest, Math.ceil(bounds.minMs / SECOND_MS))
  );
  const high = Math.max(
    low,
    Math.min(longest, Math.floor(bounds.maxMs / SECOND_MS))
  );
  const previous =
    previousMs === null ? null : Math.floor(previousMs / SECOND_MS);
  const choices: number[] = [];
  for (let seconds = low; seconds <= high; seconds += 1)
    if (seconds !== previous) choices.push(seconds);
  if (choices.length === 0)
    choices.push(high === shortest ? shortest + 1 : high - 1);
  const seconds = present(
    choices[
      Math.min(choices.length - 1, Math.floor(random() * choices.length))
    ],
    'choices[ Math.min(choices.length - 1, Math.floor(random() * choices.length)) ]'
  );
  return seconds * SECOND_MS + Math.floor(random() * JITTER_MS);
}
