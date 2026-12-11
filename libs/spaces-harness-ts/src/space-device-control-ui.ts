import { scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import {
  bringToFront,
  nodeAttribute,
  shownText,
} from '@libs/harness-ts/observations';
import { nodeAt } from '@libs/harness-ts/ui-nodes';

const STATUS = 'space-device-control-status';
const USE_DEVICE = 'space-use-this-device';

export async function deviceControlStatus(s: ProductHarness, actor: string) {
  await bringToFront(s, actor);
  return nodeAttribute(s, actor, [STATUS], 'data-control');
}

export async function deviceControlExplanation(
  s: ProductHarness,
  actor: string
) {
  await bringToFront(s, actor);
  return shownText(s, actor, [STATUS]);
}

export const useThisDevice = scenarioAction({
  name: 'useThisDevice',
  act: async (s, actor: string) => {
    await bringToFront(s, actor);
    const button = nodeAt(s, actor, [USE_DEVICE]);
    if (button === null)
      throw new Error(`${actor} has no device handoff button`);
    if ((await button.attribute('disabled')) !== null) return;
    await button.tap();
  },
});

export async function useThisDeviceDisabled(s: ProductHarness, actor: string) {
  await bringToFront(s, actor);
  return (await nodeAttribute(s, actor, [USE_DEVICE], 'disabled')) !== null;
}
