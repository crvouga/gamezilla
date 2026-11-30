import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import { check, JOURNEY_WAIT_MS, tap } from './journey-gestures';

export async function openMultiplayerFind(ui: Driver): Promise<void> {
  await ui.get('multiplayer-find').wait('visible', {
    timeoutMs: JOURNEY_WAIT_MS,
    visibleOr: ['multiplayer-open-find', 'game-result-overlay-details'],
  });
  if (!(await ui.get('multiplayer-find').isVisible())) {
    if (!(await ui.get('multiplayer-open-find').isVisible()))
      await tap(ui, 'game-result-overlay-details');
    await tap(ui, 'multiplayer-open-find');
  }
  await ui
    .get('multiplayer-find')
    .expect.visible({ timeoutMs: JOURNEY_WAIT_MS });
}

export async function chooseMultiplayerTimeControl(
  ui: Driver,
  timeControl: string
): Promise<void> {
  const id = `multiplayer-time-control-${timeControl.replace('+', '-')}`;
  await openMultiplayerFind(ui);
  await tap(ui, 'multiplayer-open-time-control');
  const option = ui.get(id);
  await option.expect.visible({ timeoutMs: JOURNEY_WAIT_MS });
  await option.key('enter');
  const row = ui.get('multiplayer-open-time-control');
  await row.expect.visible({ timeoutMs: JOURNEY_WAIT_MS });
  check(
    (await row.attribute('data-time-control')) === timeControl,
    `The requested multiplayer time control ${timeControl} was not selected`
  );
}
