// @io-wall-ok environment
import {
  chooseGlobalMenuItem,
  expectShellShown,
  pressBackUntilVisible,
} from '@libs/harness-ts/driver-gestures';
import {
  dismissGameResult,
  tapSpaceBarControl,
} from '@libs/spaces-harness-ts/space-bar-gestures';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';

const LOCAL_JOURNEY_WAIT_MS = 20_000;
const LIVE_JOURNEY_WAIT_MS = 40_000;
export const JOURNEY_WAIT_MS =
  process.env['SPEC_WORLD'] === 'live'
    ? LIVE_JOURNEY_WAIT_MS
    : LOCAL_JOURNEY_WAIT_MS;
const MUTATION_SETTLE_MS = 10_000;

export function check(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

export async function atTabShell(ui: Driver): Promise<void> {
  await expectShellShown(ui, JOURNEY_WAIT_MS);
  await ui.get(Handles.bootLoading).expect.hidden({
    timeoutMs: JOURNEY_WAIT_MS,
  });
}

export async function tap(ui: Driver, testId: string): Promise<void> {
  await ui.get(testId).tap({ timeoutMs: JOURNEY_WAIT_MS });
}

const MODE_READS = 50;

export async function openGameSetupInSpace(
  ui: Driver,
  gameId: string,
  destination: 'vs-human' | 'vs-bot' | 'multiplayer',
  family: string = gameId
): Promise<void> {
  await tap(ui, Handles.gameMenu(family));
  await expectVisible(ui, Handles.gameChoices);
  await tap(ui, Handles.gameChoice(destination));
  if (gameId === family) return;
  const mode = ui.get(Handles.gameMode(gameId));
  await mode.tap({ timeoutMs: JOURNEY_WAIT_MS });
  for (let read = 0; read < MODE_READS; read += 1) {
    if ((await mode.attribute('aria-checked')) === 'true') return;
    await mode.expect.visible({ timeoutMs: JOURNEY_WAIT_MS });
  }
  throw new Error(`${gameId} is not set up after choosing it`);
}

export async function expectVisible(ui: Driver, testId: string): Promise<void> {
  await ui.get(testId).expect.visible({ timeoutMs: JOURNEY_WAIT_MS });
}

export async function settlesWithin(
  settle: () => Promise<unknown>
): Promise<boolean> {
  try {
    await settle();
    return true;
  } catch {
    return false;
  }
}

export async function confirmSignedIn(ui: Driver): Promise<void> {
  await atTabShell(ui);
  await chooseGlobalMenuItem(ui, Handles.globalMenuAccount, JOURNEY_WAIT_MS);
  await expectVisible(ui, Handles.accountSignOut);
  await closeAccount(ui);
}

async function closeAccount(ui: Driver): Promise<void> {
  const account = ui.get(Handles.accountSignOut);
  for (let press = 0; press < 3; press++) {
    if (!(await account.isVisible())) return;
    await tap(ui, Handles.navBack);
    if (await settlesWithin(() => account.expect.hidden({ timeoutMs: 2_000 })))
      return;
  }
  await account.expect.hidden({ timeoutMs: JOURNEY_WAIT_MS });
}

export async function openTab(ui: Driver, tab: string): Promise<void> {
  await atTabShell(ui);
  if (!(await ui.get(tab).isVisible())) {
    await pressBackUntilVisible(ui, tab, JOURNEY_WAIT_MS);
  }
  await tap(ui, tab);
}

const ENTER_POLLS = 3;
const ENTER_SETTLE_MS = 5_000;

async function endIsUp(ui: Driver): Promise<boolean> {
  try {
    await ui
      .get(Handles.spaceStop)
      .expect.visible({ timeoutMs: JOURNEY_WAIT_MS });
    return true;
  } catch {
    return false;
  }
}

async function enterHostedSpace(ui: Driver): Promise<void> {
  const end = ui.get(Handles.spaceStop);
  const join = ui.get(Handles.spaceJoin);
  for (let attempt = 0; attempt < ENTER_POLLS; attempt += 1) {
    if (await end.isVisible()) return;
    if (await ui.get(Handles.spaceClose).isVisible()) {
      if (await endIsUp(ui)) return;
    }
    if (!(await join.isVisible())) {
      try {
        await join.expect.visible({ timeoutMs: ENTER_SETTLE_MS });
      } catch {
        continue;
      }
    }
    try {
      await ui.get(Handles.spaceJoin).tap({ timeoutMs: ENTER_SETTLE_MS });
    } catch (error) {
      if (await endIsUp(ui)) return;
      throw error;
    }
    if (await endIsUp(ui)) return;
  }
  check(false, 'the hosted space never opened, so it cannot be ended');
}

export async function stopActiveSpace(ui: Driver): Promise<void> {
  await dismissGameResult(ui, JOURNEY_WAIT_MS);
  await enterHostedSpace(ui);
  await tapSpaceBarControl(ui, Handles.spaceStop, JOURNEY_WAIT_MS);
  await tap(ui, Handles.spaceStopConfirm);
  await ui
    .get(Handles.spaceStopConfirm)
    .expect.hidden({ timeoutMs: MUTATION_SETTLE_MS });
  await tap(ui, Handles.spaceMutationDismiss);
  await ui
    .get(Handles.spaceMutationDismiss)
    .expect.hidden({ timeoutMs: MUTATION_SETTLE_MS });
  await expectVisible(ui, Handles.spaceStopped);
}

const LEFTOVER_HOST_LIMIT = 20;

async function showSpaces(ui: Driver): Promise<void> {
  await atTabShell(ui);
  if (!(await ui.get(Handles.spaceStart).isVisible())) {
    await openTab(ui, Handles.tabSpaces);
  }
  await expectVisible(ui, Handles.spacesListReady);
}

async function hostUsername(ui: Driver): Promise<string> {
  await openTab(ui, Handles.tabProfile);
  await expectVisible(ui, Handles.profileDisplayUsername);
  const raw = (await ui.get(Handles.profileDisplayUsername).text()) ?? '';
  const username = raw.trim().replace(/^@/, '');
  check(
    username.length > 0,
    'the profile has no username to find hosted spaces'
  );
  return username;
}

async function releaseLeftoverHostedSpaces(ui: Driver): Promise<void> {
  await showSpaces(ui);
  if (!(await ui.get(Handles.spacesHostingCount).isVisible())) return;
  const card = Handles.spaceCard(await hostUsername(ui));
  await showSpaces(ui);
  await expectVisible(ui, card);
  for (let released = 0; released < LEFTOVER_HOST_LIMIT; released += 1) {
    await showSpaces(ui);
    if (!(await ui.get(card).isVisible())) return;
    await tap(ui, card);
    await stopActiveSpace(ui);
  }
  await showSpaces(ui);
  check(
    !(await ui.get(card).isVisible()),
    'hosted spaces are still open after ending the leftovers'
  );
}

export async function hostSpace(ui: Driver): Promise<void> {
  await releaseLeftoverHostedSpaces(ui);
  await openTab(ui, Handles.tabSpaces);
  await tap(ui, Handles.spaceStart);
  await expectVisible(ui, Handles.spaceClose);
}
