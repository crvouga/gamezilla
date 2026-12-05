import { UI_SOUND_THEME } from '@pkgs/design-system-client-ts/ui-sound-theme';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { soundAssetUrls } from '@pkgs/sounds-shared-ts/sound-urls';
import type { UiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { UI_CUES } from '@pkgs/ui-root-client-ts/theme-context';
import { actorUi, scenarioAction } from './actor-ui';
import type { ProductHarness } from './harness';
import { openSettings } from './shell-actions';
import { soundSourceKey } from './sound-source';

const ASSET_URLS: Readonly<Record<string, string>> = soundAssetUrls;

function cuesBySource(): ReadonlyMap<string, readonly UiCue[]> {
  const bySource = new Map<string, UiCue[]>();
  for (const cue of UI_CUES) {
    const key = soundSourceKey(ASSET_URLS[UI_SOUND_THEME[cue]] ?? '');
    bySource.set(key, [...(bySource.get(key) ?? []), cue]);
  }
  return bySource;
}

const CUES_OF_SOURCE = cuesBySource();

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

export async function cuesHeardSinceBoundary(
  s: ProductHarness,
  actor: string
): Promise<readonly UiCue[]> {
  const played = await soundsPlayedSinceBoundary(s, actor);
  return played.flatMap((source) =>
    typeof source === 'string'
      ? (CUES_OF_SOURCE.get(soundSourceKey(source)) ?? [])
      : []
  );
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
