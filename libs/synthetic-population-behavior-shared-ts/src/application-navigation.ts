import type { ApplicationEvent } from '@libs/synthetic-population-shared-ts/application-events';
import type {
  Decision,
  OpponentDemand,
} from '@libs/synthetic-population-shared-ts/decision-policy';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import {
  EMPTY_INVENTORY,
  hasInventory,
} from '@pkgs/ui-testing-root-shared-ts/inventory';
import { leaveSpace } from './application-actions';

export async function observeAvailableSpaces(
  driver: Driver
): Promise<string[]> {
  const inventory = hasInventory(driver)
    ? await driver.inventory()
    : EMPTY_INVENTORY;
  return inventory.pressables
    .filter((item) => item.testId.startsWith('space-card-'))
    .map((item) => item.testId)
    .slice(0, 32);
}

export async function isMatchParticipant(driver: Driver): Promise<boolean> {
  return driver.get('multiplayer-colour').isVisible();
}

async function returnToSpaces(driver: Driver): Promise<boolean> {
  await leaveSpace(driver);
  for (
    let depth = 0;
    depth < 8 && !(await driver.get(Handles.tabSpaces).isVisible());
    depth += 1
  ) {
    if (!(await driver.get(Handles.navBack).isVisible())) break;
    await driver.get(Handles.navBack).tap();
  }
  if (!(await driver.get(Handles.tabSpaces).isVisible())) return false;
  await driver.get(Handles.tabSpaces).tap();
  return true;
}

export async function openSpaces(
  driver: Driver,
  decision: Pick<Decision, 'activity' | 'game'>
): Promise<Pick<ApplicationEvent, 'name' | 'action' | 'context'>> {
  if (await returnToSpaces(driver))
    return { name: 'OpenedSpaces', action: Handles.tabSpaces, context: {} };
  return {
    name: 'ControlUnavailable',
    action: Handles.tabSpaces,
    context: {
      decision: decision.activity,
      game: decision.game?.gameId ?? null,
    },
  };
}

export function unanswered(
  demand: OpponentDemand
): Pick<ApplicationEvent, 'name' | 'action' | 'context'> {
  return {
    name: 'ControlUnavailable',
    action: Handles.gameMenu(demand.gameId),
    context: {
      decision: 'matchmaking',
      game: demand.gameId,
      timeControl: demand.timeControl,
    },
  };
}
