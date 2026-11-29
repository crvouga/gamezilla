import { Handles } from '@libs/test-ids-shared-ts/handles';
import { actorUi, scenarioAction } from './actor-ui';
import type { ProductHarness } from './harness';
import { openSettings } from './shell-actions';

/** Observe the saved sound choice on the device the scenario is driving. */
export async function readSoundsOn(s: ProductHarness, actor: string) {
  const handle = s.actors.get(actor);
  if (handle === undefined) throw new Error('Missing sound preference actor');
  await s.session.waitForIdle();
  return handle.device.soundsOn();
}

/**
 * Turn the app's sounds on or off through the real Settings switch, then
 * return to what the person was doing.
 */
export const configureSounds = scenarioAction({
  name: 'configureSounds',
  async act(s, actor: string, on: boolean) {
    const ui = await actorUi(s, actor);
    const handle = s.actors.get(actor);
    if (handle === undefined) throw new Error('Missing sound preference actor');
    const path = await handle.currentPath();
    const current = await readSoundsOn(s, actor);
    await Promise.resolve(openSettings.act(s, actor));
    await ui.get(Handles.settingsSound).tap({ timeoutMs: 15_000 });
    if (current !== on)
      await ui.get(Handles.soundEffectsSwitch).tap({ timeoutMs: 15_000 });
    await s.session.waitForIdle();
    await handle.openLink(path);
    await s.session.waitForIdle();
  },
});
