import { actorUi } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { bringToFront } from '@libs/harness-ts/observations';
import { soundSourceKey } from '@libs/harness-ts/sound-source';
import { soundAssetUrls } from '@pkgs/sounds-shared-ts/sound-urls';

/**
 * Whether a person's multiplayer screen shows one multiplayer clock as low
 * on time; null while that clock is not on their screen.
 */
export async function shownMultiplayerClockLow(
  s: ProductHarness,
  actor: string,
  side: 'white' | 'black'
): Promise<boolean | null> {
  await bringToFront(s, actor);
  const clock = (await actorUi(s, actor)).get(`multiplayer-${side}-clock`);
  if (!(await clock.isVisible())) return null;
  return (await clock.attribute('data-low')) === 'true';
}

/**
 * How many times this device has sounded the low on time warning: its
 * actual playback calls, never a player's status.
 */
export async function lowOnTimeWarningsHeard(
  s: ProductHarness,
  actor: string
): Promise<number> {
  const device = s.actors.get(actor)?.device;
  if (device === undefined) throw new Error(`Missing sound device: ${actor}`);
  const warning = soundSourceKey(soundAssetUrls['gameplay.timerWarning']);
  return (await device.playedAudioSources()).filter(
    (source) => typeof source === 'string' && soundSourceKey(source) === warning
  ).length;
}
