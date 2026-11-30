import type { ProductHarness } from '@libs/harness-ts/harness';
import { bringToFront } from '@libs/harness-ts/observations';
import { multiplayerText } from './multiplayer-reads';

export const FIRST_MOVE_COUNTDOWN = 'multiplayer-first-move-countdown';

export async function firstMoveCountdownSeconds(
  s: ProductHarness,
  actor: string
): Promise<number | null> {
  await bringToFront(s, actor);
  const text = await multiplayerText(s, actor, FIRST_MOVE_COUNTDOWN);
  if (text === null) return null;
  const seconds = /(\d+)\D*$/.exec(text)?.[1];
  if (seconds === undefined)
    throw new Error(`${actor}'s countdown shows no seconds: "${text}"`);
  return Number(seconds);
}
