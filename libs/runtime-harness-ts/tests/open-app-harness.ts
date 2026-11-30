import type { OpenHarnessOptions } from '@libs/harness-ts/mode';
import type { OpenHarness } from '@libs/harness-ts/open-harness';
import { openHarness as openSystemHarness } from '@libs/harness-ts/open-harness';
import { APP_SYSTEM } from '@libs/runtime-harness-ts/app-composition';

export function openHarness(
  options?: OpenHarnessOptions
): Promise<OpenHarness> {
  return openSystemHarness(APP_SYSTEM, options);
}
