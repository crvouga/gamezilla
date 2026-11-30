import { CONNECT_FOUR_HARNESS_GAME } from '@libs/connect-four-harness-ts/connect-four-harness-game';
import {
  gameSystem,
  openGameHarness,
} from '@libs/game-session-harness-ts/game-system';
import type { OpenHarnessOptions } from '@libs/harness-ts/mode';
import type { OpenHarness } from '@libs/harness-ts/open-harness';

const CONNECT_FOUR_SYSTEM = gameSystem('connect-four', [
  CONNECT_FOUR_HARNESS_GAME,
]);

export function openHarness(
  options?: OpenHarnessOptions
): Promise<OpenHarness> {
  return openGameHarness(CONNECT_FOUR_SYSTEM, options);
}
