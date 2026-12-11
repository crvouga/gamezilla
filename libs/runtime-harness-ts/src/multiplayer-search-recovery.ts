import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import { attemptSucceeds } from './journey-attempt';
import { JOURNEY_WAIT_MS, stopActiveSpace, tap } from './journey-gestures';

const COMMAND_POLLS = 10;

async function leavingCommand(ui: Driver): Promise<string> {
  for (let poll = 0; poll < COMMAND_POLLS; poll += 1) {
    if (await ui.get('multiplayer-resign').isVisible())
      return 'multiplayer-resign';
    if (
      await attemptSucceeds(() =>
        ui
          .get('multiplayer-abort')
          .expect.visible({ timeoutMs: JOURNEY_WAIT_MS / COMMAND_POLLS })
      )
    )
      return 'multiplayer-abort';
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

async function gameOutcome(ui: Driver): Promise<string | null> {
  return ui.get('multiplayer-game').attribute('data-outcome');
}

async function isOngoingGame(ui: Driver): Promise<boolean> {
  if (!(await ui.get('multiplayer-game').isVisible())) return false;
  return (await gameOutcome(ui)) === 'ongoing';
}

async function gameFinishedDuringLeave(ui: Driver): Promise<boolean> {
  const outcome = await gameOutcome(ui);
  return Boolean(outcome) && outcome !== 'ongoing';
}

async function beginLeaving(ui: Driver): Promise<string | null> {
  try {
    if (await ui.get('multiplayer-open-commands').isVisible())
      await tap(ui, 'multiplayer-open-commands');
    const command = await leavingCommand(ui);
    await tap(ui, command);
    return command;
  } catch (error) {
    const outcome = await gameOutcome(ui);
    if (!outcome || outcome === 'ongoing') throw error;
    return null;
  }
}

async function retireAfterRefusedAbort(ui: Driver): Promise<boolean> {
  await tap(ui, 'multiplayer-cancel');
  if (!(await ui.get('multiplayer-resign').isVisible()))
    await tap(ui, 'multiplayer-open-commands');
  await tap(ui, 'multiplayer-resign');
  return confirmLeaving(ui);
}

export async function retirePreviousMultiplayer(ui: Driver): Promise<void> {
  await stopSearch(ui);
  if (!(await isOngoingGame(ui))) return;
  const command = await beginLeaving(ui);
  if (command === null) return;
  if (await confirmLeaving(ui)) return;
  if (await gameFinishedDuringLeave(ui)) {
    await tap(ui, 'multiplayer-cancel');
    return;
  }
  if (command === 'multiplayer-abort' && (await retireAfterRefusedAbort(ui)))
    return;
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

export async function stopMultiplayerSpace(ui: Driver): Promise<void> {
  await retirePreviousMultiplayer(ui);
  await stopActiveSpace(ui);
}
