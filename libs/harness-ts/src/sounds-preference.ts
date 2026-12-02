import { Handles } from '@libs/test-ids-shared-ts/handles';
import { actorUi, scenarioAction } from './actor-ui';
import type { ProductHarness } from './harness';
import { openSettings } from './shell-actions';

const soundBoundaries = new WeakMap<object, number>();

function actorHandle(s: ProductHarness, actor: string) {
  const handle = s.actors.get(actor);
  if (handle === undefined) throw new Error('Missing sound device actor');
  return handle;
}

export async function markSoundBoundary(
  s: ProductHarness,
  actor: string
): Promise<void> {
  const handle = actorHandle(s, actor);
  soundBoundaries.set(
    handle,
    (await handle.device.playedAudioSources()).length
  );
}

export async function soundsPlayedSinceBoundary(
  s: ProductHarness,
  actor: string
): Promise<readonly unknown[]> {
  const handle = actorHandle(s, actor);
  const played = await handle.device.playedAudioSources();
  return played.slice(soundBoundaries.get(handle) ?? 0);
}

export async function readSoundsOn(s: ProductHarness, actor: string) {
  const handle = s.actors.get(actor);
  if (handle === undefined) throw new Error('Missing sound preference actor');
  await s.session.waitForIdle();
  return handle.device.soundsOn();
}

export const configureSounds = scenarioAction({
  name: 'configureSounds',
  async act(s, actor: string, on: boolean) {
    const ui = await actorUi(s, actor);
    const handle = s.actors.get(actor);
    if (handle === undefined) throw new Error('Missing sound preference actor');
    const path = await handle.currentPath();
    const current = await readSoundsOn(s, actor);
    await Promise.resolve(openSettings.act(s, actor));
    if (current !== on)
      await ui.get(Handles.soundEffectsSwitch).tap({ timeoutMs: 15_000 });
    await s.session.waitForIdle();
    await handle.openLink(path);
    await s.session.waitForIdle();
    await markSoundBoundary(s, actor);
  },
});
