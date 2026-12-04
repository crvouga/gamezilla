import { Handles } from '@libs/test-ids-shared-ts/handles';
import { type ActorHarness, actorUi } from './actor-ui';
import { expectShellShown } from './driver-gestures';

const WAIT_MS = 15_000;

export async function chooseOfflineCommand(
  s: ActorHarness,
  actorId: string,
  offline: boolean
): Promise<void> {
  const ui = await actorUi(s, actorId);
  if ((await ui.get(Handles.statusWorkOffline).isVisible()) === offline) return;
  await expectShellShown(ui, WAIT_MS);
  const account = ui.get(Handles.statusCurrentUser);
  const chrome = (await account.isVisible())
    ? account
    : ui.get(Handles.spaceClose);
  await chrome.key('commandPalette');
  const input = ui.get(Handles.commandPaletteInput);
  await input.expect.visible({ timeoutMs: WAIT_MS });
  await input.clear();
  await input.input(offline ? 'Work offline' : 'Work online');
  await input.key('enter');
  await s.session.waitForIdle();
}
