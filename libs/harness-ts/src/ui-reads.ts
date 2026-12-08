import { hasInventory } from '@pkgs/ui-testing-root-shared-ts/inventory';
import { actorUi } from './actor-ui';
import type { ProductHarness } from './harness';
import { actorHtml } from './observations';

export async function tabsVisible(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  const tabs = s.harness.composition.clients.flatMap(
    (client) => client.tabs ?? []
  );
  for (const tab of tabs) {
    if (!(await ui.get(tab.testID).isVisible())) return false;
  }
  return true;
}

export async function onScreen(
  s: ProductHarness,
  actorId: string,
  screenId: string
): Promise<boolean> {
  const handle = s.actors.get(actorId);
  if (handle !== undefined && hasInventory(handle.ui)) {
    const inventory = await handle.ui.inventory();
    return inventory.screen === screenId;
  }
  const html = await actorHtml(s, actorId);
  return html?.includes(`data-screen="${screenId}"`) ?? false;
}
