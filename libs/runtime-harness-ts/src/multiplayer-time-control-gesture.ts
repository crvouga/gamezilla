import { Handles } from '@libs/test-ids-shared-ts/handles';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import { check, JOURNEY_WAIT_MS, tap } from './journey-gestures';

export async function openMultiplayerFind(ui: Driver): Promise<void> {
  await ui.get('multiplayer-find').wait('visible', {
    timeoutMs: JOURNEY_WAIT_MS,
    visibleOr: ['game-result-close', Handles.navBack],
  });
  if (await ui.get('multiplayer-find').isVisible()) return;
  if (await ui.get('game-result-close').isVisible())
    await tap(ui, 'game-result-close');
  await tap(ui, Handles.navBack);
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
  const option = ui.get(id);
  await option.expect.visible({ timeoutMs: JOURNEY_WAIT_MS });
  await option.key('enter');
  check(
    (await option.attribute('aria-pressed')) === 'true',
    `The requested multiplayer time control ${timeControl} was not selected`
  );
}
