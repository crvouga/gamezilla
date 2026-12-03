import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import { endActiveSpace, JOURNEY_WAIT_MS, tap } from './journey-gestures';

const COMMAND_POLLS = 10;

async function leavingCommand(ui: Driver): Promise<string> {
  for (let poll = 0; poll < COMMAND_POLLS; poll += 1) {
    if (await ui.get('multiplayer-resign').isVisible())
      return 'multiplayer-resign';
    try {
      await ui
        .get('multiplayer-abort')
        .expect.visible({ timeoutMs: JOURNEY_WAIT_MS / COMMAND_POLLS });
      return 'multiplayer-abort';
    } catch {}
  }
  return 'multiplayer-resign';
}

async function stopSearch(ui: Driver): Promise<void> {
  if (await ui.get('multiplayer-stop').isVisible()) {
    try {
      await tap(ui, 'multiplayer-stop');
    } catch (error) {
      if (
        (await ui.get('multiplayer-stop').isVisible()) ||
        !(await ui.get('multiplayer-game').isVisible())
      )
        throw error;
    }
    await ui
      .get('multiplayer-stop')
      .expect.hidden({ timeoutMs: JOURNEY_WAIT_MS });
  }
}

export async function retirePreviousMultiplayer(ui: Driver): Promise<void> {
  await stopSearch(ui);
  if (!(await ui.get('multiplayer-game').isVisible())) return;
  if (
    (await ui.get('multiplayer-game').attribute('data-outcome')) !== 'ongoing'
  )
    return;
  let command: string;
  try {
    await tap(ui, 'multiplayer-open-commands');
    command = await leavingCommand(ui);
    await tap(ui, command);
  } catch (error) {
    const outcome = await ui.get('multiplayer-game').attribute('data-outcome');
    if (!outcome || outcome === 'ongoing') throw error;
    return;
  }
  if (await confirmLeaving(ui)) return;
  const outcome = await ui.get('multiplayer-game').attribute('data-outcome');
  if (outcome && outcome !== 'ongoing') {
    await tap(ui, 'multiplayer-cancel');
    return;
  }
  if (command === 'multiplayer-abort') {
    await tap(ui, 'multiplayer-cancel');
    if (!(await ui.get('multiplayer-resign').isVisible()))
      await tap(ui, 'multiplayer-open-commands');
    await tap(ui, 'multiplayer-resign');
    if (await confirmLeaving(ui)) return;
  }
  throw new Error(
    'The multiplayer retirement was refused while the game is still ongoing'
  );
}

async function confirmLeaving(ui: Driver): Promise<boolean> {
  await tap(ui, 'multiplayer-confirm');
  await ui.get('multiplayer-dismiss').wait('visible', {
    timeoutMs: JOURNEY_WAIT_MS,
    visibleOr: ['multiplayer-confirm-error'],
  });
  if (!(await ui.get('multiplayer-dismiss').isVisible())) return false;
  await tap(ui, 'multiplayer-dismiss');
  return true;
}

export async function endMultiplayerSpace(ui: Driver): Promise<void> {
  await retirePreviousMultiplayer(ui);
  await endActiveSpace(ui);
}
