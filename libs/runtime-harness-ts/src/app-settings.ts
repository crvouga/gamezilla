import { APP_VERSION } from '@libs/app-root-shared-ts/app-metadata';
import { actorUi, scenarioAction } from '@libs/harness-ts/actor-ui';
import { openGlobalMenu } from '@libs/harness-ts/driver-gestures';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { nodeText, visible } from '@libs/harness-ts/observations';
import { chooseOfflineCommand } from '@libs/harness-ts/offline-gestures';
import { openSettings } from '@libs/harness-ts/shell-actions';
import { markSoundBoundary } from '@libs/harness-ts/sounds-preference';
import { Handles } from '@libs/test-ids-shared-ts/handles';

const WAIT_MS = 15_000;

export const APP_VERSION_INSTALLED = APP_VERSION;

export const turnSoundsOff = scenarioAction({
  name: 'turnSoundsOff',
  act: async (s, actorId: string) => {
    await Promise.resolve(openSettings.act(s, actorId));
    const ui = await actorUi(s, actorId);
    const sound = ui.get(Handles.soundEffectsSwitch);
    if ((await sound.attribute('aria-checked')) === 'true')
      await sound.tap({ timeoutMs: WAIT_MS });
    await s.session.waitForIdle();
    await markSoundBoundary(s, actorId);
  },
});

async function offlineSwitchOn(
  s: ProductHarness,
  actorId: string
): Promise<boolean | null> {
  if ((await nodeText(s, actorId, [Handles.settingsWorkOffline])) === null)
    return null;
  const ui = await actorUi(s, actorId);
  const checked = await ui
    .get(Handles.settingsWorkOfflineSwitch)
    .attribute('aria-checked');
  return checked === null ? null : checked === 'true';
}

export const setWorkOfflineInSettings = scenarioAction({
  name: 'setWorkOfflineInSettings',
  act: async (s, actorId: string, offline: boolean) => {
    await Promise.resolve(openSettings.act(s, actorId));
    const ui = await actorUi(s, actorId);
    const isOffline = (await offlineSwitchOn(s, actorId)) === true;
    if (isOffline !== offline) {
      await ui
        .get(Handles.settingsWorkOfflineSwitch)
        .tap({ timeoutMs: WAIT_MS });
      await s.session.waitForIdle();
    }
  },
});

export const setWorkOfflineInCommandPalette = scenarioAction({
  name: 'setWorkOfflineInCommandPalette',
  act: async (s, actorId: string, offline: boolean) => {
    await Promise.resolve(openSettings.act(s, actorId));
    await chooseOfflineCommand(s, actorId, offline);
  },
});

export const setWorkOfflineFromCurrentPlace = scenarioAction({
  name: 'setWorkOfflineFromCurrentPlace',
  act: async (s, actorId: string, offline: boolean) => {
    await chooseOfflineCommand(s, actorId, offline);
  },
});

async function pressAbout(s: ProductHarness, actorId: string): Promise<void> {
  const ui = await actorUi(s, actorId);
  await ui.get(Handles.settingsAbout).tap({ timeoutMs: WAIT_MS });
  await ui.get(Handles.aboutVersion).expect.visible({ timeoutMs: WAIT_MS });
}

export const openAbout = scenarioAction({
  name: 'openAbout',
  act: async (s, actorId: string) => {
    await Promise.resolve(openSettings.act(s, actorId));
    await pressAbout(s, actorId);
  },
});

const SETTINGS_SOUND_SETTLE_MS = 1000;

export const pressAboutAfterSettingsSettles = scenarioAction({
  name: 'pressAboutAfterSettingsSettles',
  act: async (s, actorId: string) => {
    await Promise.resolve(openSettings.act(s, actorId));
    await s.session.advanceTime(SETTINGS_SOUND_SETTLE_MS);
    await markSoundBoundary(s, actorId);
    await pressAbout(s, actorId);
  },
});

const VOLUME_STEP_PERCENT = 10;

export const setVolumeInSettings = scenarioAction({
  name: 'setVolumeInSettings',
  act: async (s, actorId: string, percent: number) => {
    if (percent % VOLUME_STEP_PERCENT !== 0)
      throw new Error(
        `Volume moves in steps of ${String(VOLUME_STEP_PERCENT)}`
      );
    await Promise.resolve(openSettings.act(s, actorId));
    const volume = (await actorUi(s, actorId)).get(
      Handles.settingsVolumeControl
    );
    await volume.input(String(percent));
    await s.session.waitForIdle();
    await s.session.advanceTime(SETTINGS_SOUND_SETTLE_MS);
    await markSoundBoundary(s, actorId);
  },
});

export async function volumeOfferedInSettings(
  s: ProductHarness,
  actorId: string
): Promise<boolean | null> {
  const ui = await actorUi(s, actorId);
  if (!(await ui.get(Handles.soundEffectsSwitch).isVisible())) return null;
  return ui.get(Handles.settingsVolumeControl).isVisible();
}

export async function volumeShownInSettings(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  const ui = await actorUi(s, actorId);
  return ui.get(Handles.settingsVolumeControl).attribute('aria-valuetext');
}

export async function soundShownInSettings(s: ProductHarness, actorId: string) {
  const ui = await actorUi(s, actorId);
  return ui.get(Handles.soundEffectsSwitch).attribute('aria-checked');
}

export const turnSoundsOnFromMenu = scenarioAction({
  name: 'turnSoundsOnFromMenu',
  act: async (s, actorId: string) => {
    const ui = await actorUi(s, actorId);
    await openGlobalMenu(ui, Handles.globalMenuSound, WAIT_MS);
    await ui.get(Handles.globalMenuSound).tap({ timeoutMs: WAIT_MS });
    await s.session.waitForIdle();
  },
});

export async function workOfflineShownInSettings(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  const on = await offlineSwitchOn(s, actorId);
  if (on === null) return null;
  return on ? 'Offline' : 'Online';
}

export async function signInFailureShown(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  return nodeText(s, actorId, [Handles.authSignInFailed]);
}

export async function workingOfflineChoice(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  return ui.get(Handles.statusWorkOffline).isVisible();
}

export async function versionShownInAbout(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  return nodeText(s, actorId, [Handles.aboutVersion]);
}

export const openConnectionInSettings = scenarioAction({
  name: 'openConnectionInSettings',
  act: async (s, actorId: string) => {
    await Promise.resolve(openSettings.act(s, actorId));
    const ui = await actorUi(s, actorId);
    await ui.get(Handles.settingsConnection).tap({ timeoutMs: WAIT_MS });
    await s.session.waitForIdle();
  },
});

export async function connectionStateShown(
  s: ProductHarness,
  actorId: string
): Promise<'connected' | 'missing' | 'checking' | null> {
  for (const state of ['connected', 'missing', 'checking'] as const) {
    if (await visible(s, actorId, [Handles.connectionState(state)]))
      return state;
  }
  return null;
}

export function withoutConnectionShown(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  return nodeText(s, actorId, [Handles.connectionWithoutConnection]);
}
