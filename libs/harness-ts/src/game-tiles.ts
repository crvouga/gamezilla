import { Handles } from '@libs/test-ids-shared-ts/handles';
import type { DriverNode } from '@pkgs/ui-testing-root-shared-ts/driver';
import { pollUntil } from './actor-ui';
import type { ProductHarness } from './harness';

export function gameFamilyOf(s: ProductHarness, gameId: string): string {
  const registered = s.harness.composition.app.turnGames.games.find(
    (game) => game.rules.id === gameId
  );
  return registered?.rules.family ?? gameId;
}

export function gameTile(s: ProductHarness, gameId: string): string {
  return Handles.gameMenu(gameFamilyOf(s, gameId));
}

export async function chooseGameMode(
  ui: { get(testId: string): DriverNode },
  gameId: string
): Promise<boolean> {
  const mode = ui.get(Handles.gameMode(gameId));
  if (!(await mode.isVisible())) return false;
  if ((await mode.attribute('aria-checked')) === 'true') return false;
  await mode.tap();
  return true;
}

export async function selectedSetupMode(
  ui: { get(testId: string): DriverNode },
  gameId: string
): Promise<boolean> {
  return (
    (await ui.get(Handles.gameMode(gameId)).attribute('aria-checked')) ===
    'true'
  );
}

export async function setUpGameMode(
  s: ProductHarness,
  ui: { get(testId: string): DriverNode },
  gameId: string
): Promise<void> {
  await pollUntil(
    s,
    async () => {
      if (await selectedSetupMode(ui, gameId)) return true;
      await chooseGameMode(ui, gameId);
      return null;
    },
    { maxMs: 15_000, stepMs: 1, description: `the setup of ${gameId}` }
  );
}
