import { openGameSessionPlace } from '@libs/game-session-harness-ts/game-session-places';
import {
  readGameSessionRefusal,
  readGameSessionScreen,
} from '@libs/game-session-harness-ts/game-session-screen';
import { chooseGameSession } from '@libs/game-session-harness-ts/game-session-ui';
import { actorUi, pollUntil, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  LIGHT_CYCLES_RIDER_NAMES,
  type LightCyclesRiderName,
  lightCyclesBoard,
} from './light-cycles-board-view';
import {
  LIGHT_CYCLES_SIDES,
  type LightCyclesBotLevel,
  lightCyclesLineup,
  lightCyclesObserver,
  rememberLineup,
} from './light-cycles-lineup';

const TARGET = 'game-session-option-target-score';
const TARGET_VALUE = `${TARGET}-value`;
const TARGET_RANGE = `${TARGET}-range`;
const OPTIONS_ROW = 'game-session-rules';

const SETTLED_MS = 5000;

async function tapSettled(s: ProductHarness, actor: string, control: string) {
  const before = (await readGameSessionScreen(s, actor))?.current?.revision;
  await (await actorUi(s, actor)).get(control).tap();
  await pollUntil(
    s,
    async () => {
      const screen = await readGameSessionScreen(s, actor);
      return screen?.current?.revision !== before || screen?.error !== ''
        ? true
        : null;
    },
    { maxMs: SETTLED_MS, stepMs: 25, description: `${actor}'s choice settled` }
  );
}

async function readTargetStepper(s: ProductHarness, actor: string) {
  const value = (await actorUi(s, actor)).get(TARGET_VALUE);
  const number = async (name: string) => Number(await value.attribute(name));
  return {
    value: await number('aria-valuenow'),
    min: await number('aria-valuemin'),
    max: await number('aria-valuemax'),
  };
}

export const chooseTargetScore = scenarioAction({
  name: 'chooseTargetScore',
  act: async (s, actor: string, target: number) => {
    if (!(await openGameSessionPlace(s, actor, OPTIONS_ROW, TARGET_VALUE))) {
      await chooseGameSession(s, actor, {
        operation: 'rules',
        choice: String(target),
      });
      return;
    }
    let shown = await readTargetStepper(s, actor);
    if (target < shown.min || target > shown.max) return;
    const taps = shown.max - shown.min + 1;
    for (let tap = 0; tap < taps && shown.value !== target; tap++) {
      await tapSettled(
        s,
        actor,
        `${TARGET}-${target > shown.value ? 'increase' : 'decrease'}`
      );
      const next = await readTargetStepper(s, actor);
      if (next.value === shown.value) return;
      shown = next;
    }
  },
});

export async function targetScoreShown(
  s: ProductHarness,
  actor?: string
): Promise<number> {
  const who = actor ?? lightCyclesObserver(s);
  const board = await lightCyclesBoard(s, who);
  if (board !== null) return board.targetScore;
  if (!(await openGameSessionPlace(s, who, OPTIONS_ROW, TARGET_VALUE)))
    throw new Error(`${who} sees no target score`);
  return (await readTargetStepper(s, who)).value;
}

export async function targetScoreRefusalShown(
  s: ProductHarness,
  actor: string
): Promise<boolean> {
  const range = (await actorUi(s, actor)).get(TARGET_RANGE);
  return (
    (await range.isVisible()) &&
    ((await range.text()) ?? '').includes('from 1 to 9')
  );
}

export const chooseBot = scenarioAction({
  name: 'chooseBot',
  act: async (
    s,
    actor: string,
    rider: LightCyclesRiderName,
    level: LightCyclesBotLevel
  ) => {
    const index = LIGHT_CYCLES_RIDER_NAMES.indexOf(rider);
    const side = present(
      LIGHT_CYCLES_SIDES[index],
      'LIGHT_CYCLES_SIDES[index]'
    );
    const button = `play-bots-${side}-difficulty-${level}`;
    if (
      await openGameSessionPlace(s, actor, `play-bots-${side}-choices`, button)
    ) {
      const chosen = await (await actorUi(s, actor))
        .get(button)
        .attribute('data-selected');
      if (chosen !== 'true') await tapSettled(s, actor, button);
    } else
      await chooseGameSession(s, actor, {
        operation: 'difficulty',
        side,
        difficulty: level,
      });
    if ((await readGameSessionRefusal(s, actor)) === '') {
      const lineup = lightCyclesLineup(s);
      const seats = [...lineup.seats];
      seats[index] = { bot: level };
      rememberLineup(s, { ...lineup, seats });
    }
  },
});

export async function refusalTold(
  s: ProductHarness,
  actor: string
): Promise<string> {
  return (await readGameSessionRefusal(s, actor)) ?? '';
}
