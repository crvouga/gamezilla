import { expect, test } from 'bun:test';
import { leaveSpace } from '@libs/synthetic-population-behavior-shared-ts/application-actions';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { automationDriver } from './automation-driver';

const RESULT_CLOSE = 'game-result-close';

function hostOfFinishedGame() {
  const visible = new Set<string>([RESULT_CLOSE, Handles.spaceStop]);
  const next: Readonly<Record<string, readonly string[]>> = {
    [Handles.spaceStop]: [Handles.spaceStopConfirm],
    [Handles.spaceStopConfirm]: [Handles.spaceMutationDismiss],
    [Handles.spaceMutationDismiss]: [Handles.spaceStoppedBack],
    [Handles.spaceStoppedBack]: [Handles.tabSpaces],
  };
  return automationDriver({
    visible,
    onTap: (id) => {
      if (id !== RESULT_CLOSE && visible.has(RESULT_CLOSE))
        throw new Error(`${id} is covered by the game result`);
      visible.delete(id);
      if (id === Handles.spaceStopConfirm) visible.delete(Handles.spaceStop);
      for (const shown of next[id] ?? []) visible.add(shown);
    },
  });
}

// regression: synthetic-host-stuck-behind-result-and-stopped-space
test('a host leaving after a finished game closes its result and leaves the stopped space', async () => {
  const { driver, actions } = hostOfFinishedGame();
  await leaveSpace(driver);
  expect(actions).toEqual([
    RESULT_CLOSE,
    Handles.spaceStop,
    Handles.spaceStopConfirm,
    Handles.spaceMutationDismiss,
    Handles.spaceStoppedBack,
  ]);
  expect(await driver.get(Handles.tabSpaces).isVisible()).toBe(true);
});
