import type { OpponentDemand } from '@libs/synthetic-population-shared-ts/decision-policy';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { GameAutomation } from '@pkgs/turn-game-shared-ts/game-automation';
import type { GamePositionRules } from '@pkgs/turn-game-shared-ts/game-rules';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';

const FIND_AN_OPPONENT = Handles.gameChoice('multiplayer');
const SPACE_STAGE_WAIT_MS = 5_000;

async function awaitSpaceStage(driver: Driver): Promise<void> {
  const loading = driver.get(Handles.spaceLoading);
  if (!(await loading.isVisible())) return;
  try {
    await loading.wait('hidden', { timeoutMs: SPACE_STAGE_WAIT_MS });
  } catch {
    return;
  }
}

async function takeOverFromOtherDevice(driver: Driver): Promise<void> {
  const handoff = driver.get('space-use-this-device');
  if (!(await handoff.isVisible())) return;
  if ((await handoff.attribute('disabled')) !== null) return;
  await handoff.tap();
}

async function tapSpaceChoice(driver: Driver, testId: string): Promise<void> {
  const choice = driver.get(testId);
  await choice.wait('enabled', { timeoutMs: SPACE_STAGE_WAIT_MS });
  await choice.tap();
}

export async function openMultiplayer(
  driver: Driver,
  games: readonly { readonly rules: Pick<GamePositionRules, 'id'> }[],
  random: () => number,
  preferred: readonly string[] = []
): Promise<void> {
  await awaitSpaceStage(driver);
  await takeOverFromOtherDevice(driver);
  if (await driver.get(FIND_AN_OPPONENT).isVisible()) {
    await tapSpaceChoice(driver, FIND_AN_OPPONENT);
    return;
  }
  const offered: (typeof games)[number][] = [];
  for (const game of games)
    if (await driver.get(Handles.gameMenu(game.rules.id)).isVisible())
      offered.push(game);
  if (offered.length === 0) return;
  const favored = offered.filter((game) => preferred.includes(game.rules.id));
  const choices = favored.length > 0 ? favored : offered;
  const index =
    choices.length === 1 ? 0 : Math.floor(random() * choices.length);
  const selected = choices[index];
  if (selected === undefined) throw new Error('Invalid game selection draw');
  await tapSpaceChoice(driver, Handles.gameMenu(selected.rules.id));
  await tapSpaceChoice(driver, FIND_AN_OPPONENT);
}

const RESULT = 'multiplayer-new-opponent';
const RESULT_CLOSE = 'game-result-close';

async function backToSetup(driver: Driver): Promise<void> {
  if (await driver.get(RESULT_CLOSE).isVisible())
    await driver.get(RESULT_CLOSE).tap();
  await driver.get(Handles.navBack).tap();
  await driver.get('multiplayer-find').wait('visible');
}

async function openSearchHub(driver: Driver): Promise<void> {
  const hub = driver.get('multiplayer-find');
  await hub.wait('visible', { visibleOr: [RESULT] });
  if (await hub.isVisible()) return;
  await backToSetup(driver);
}

export async function reachSearchHub(driver: Driver): Promise<boolean> {
  if (await driver.get('multiplayer-find').isVisible()) return true;
  if (!(await driver.get(RESULT).isVisible())) return false;
  await backToSetup(driver);
  return true;
}

function clockOf(timeControl: string): string {
  return timeControl.split('/').at(-1) ?? '';
}

const clockChoice = (clock: string) =>
  `multiplayer-time-control-${clock.replace('+', '-')}`;

async function chooseClock(driver: Driver, clock: string): Promise<boolean> {
  const choice = driver.get(clockChoice(clock));
  if (!(await choice.isVisible()))
    return !(await driver.get(clockChoice('1+0')).isVisible());
  if ((await choice.attribute('aria-pressed')) !== 'true') await choice.tap();
  return (await choice.attribute('aria-pressed')) === 'true';
}

export async function findOpponentFor(
  driver: Driver,
  demand: OpponentDemand
): Promise<boolean> {
  for (let step = 0; step < 8; step += 1) {
    if (await driver.get(Handles.gameMenu(demand.gameId)).isVisible()) {
      await tapSpaceChoice(driver, Handles.gameMenu(demand.gameId));
      await tapSpaceChoice(driver, FIND_AN_OPPONENT);
      await openSearchHub(driver);
      if (!(await chooseClock(driver, clockOf(demand.timeControl))))
        return false;
      await driver.get('multiplayer-find').tap();
      return true;
    }
    if (!(await driver.get(Handles.navBack).isVisible())) return false;
    await driver.get(Handles.navBack).tap();
  }
  return false;
}

export function gameForPosition(
  games: readonly GameAutomation<Driver>[],
  position: string
): GameAutomation<Driver> {
  const matches = games.filter((game) => game.rules.recognizes(position));
  if (matches.length !== 1)
    throw new Error(
      'The current game has no unique registered automation adapter'
    );
  return present(matches[0], 'matches[0]');
}
