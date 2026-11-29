import { operateGameSessionControls } from '@libs/game-session-harness-ts/game-session-controls';
import { openGameSessionPlace } from '@libs/game-session-harness-ts/game-session-places';
import {
  readGameSessionRefusal,
  readGameSessionScreen,
} from '@libs/game-session-harness-ts/game-session-screen';
import { chooseGameSession } from '@libs/game-session-harness-ts/game-session-ui';
import { actorUi, pollUntil, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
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

/** The frame's generic stepper for the game's `target-score` option. */
const TARGET = 'game-session-option-target-score';
const TARGET_VALUE = `${TARGET}-value`;
const TARGET_RANGE = `${TARGET}-range`;
/** The lobby's row that opens the game's own options. */
const OPTIONS_ROW = 'game-session-rules';

const SETTLED_MS = 5000;

/** A control was used: time runs until the game session takes the choice or refuses it. */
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

/** The target score the stepper shows and the range it offers. */
async function readTargetStepper(s: ProductHarness, actor: string) {
  const value = (await actorUi(s, actor)).get(TARGET_VALUE);
  const number = async (name: string) => Number(await value.attribute(name));
  return {
    value: await number('aria-valuenow'),
    min: await number('aria-valuemin'),
    max: await number('aria-valuemax'),
  };
}

/**
 * `actor` chooses the target score with the game options where their screen
 * offers them: steps it one round win at a time to `target`, each step
 * taken before the next. The stepper offers only 1 to 9, so a target
 * outside that range is never chosen, and the range under it says why. A
 * screen without the stepper (someone who only reads the options, or a game
 * already started) sends the choice as a modified device would, so any
 * refusal is the product's.
 */
export const chooseTargetScore = scenarioAction({
  name: 'chooseTargetScore',
  act: async (s, actor: string, target: number) => {
    // The game's options are their own place, behind the lobby's row.
    if (!(await openGameSessionPlace(s, actor, OPTIONS_ROW, TARGET_VALUE))) {
      await chooseGameSession(s, actor, {
        operation: 'rules',
        choice: String(target),
      });
      return;
    }
    let shown = await readTargetStepper(s, actor);
    if (target < shown.min || target > shown.max) return;
    while (shown.value !== target) {
      await tapSettled(
        s,
        actor,
        `${TARGET}-${target > shown.value ? 'increase' : 'decrease'}`
      );
      const next = await readTargetStepper(s, actor);
      // A step the product refused leaves the value where it was.
      if (next.value === shown.value) return;
      shown = next;
    }
  },
});

/**
 * The target score the game's creator sees, or `actor`: the arena's round
 * line once the game shows its arena. Before the game starts there is no
 * arena, only the lobby, so it is read where a person looks for it — the
 * game options, opened by the lobby's row.
 */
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

/** Whether `actor`'s game options say the target score must be from 1 to 9. */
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

/**
 * `actor` chooses a bot at `level` to ride `rider`: the bot's level on its
 * card in the set-up, with the screen's controls where it offers them.
 */
export const chooseBot = scenarioAction({
  name: 'chooseBot',
  act: async (
    s,
    actor: string,
    rider: LightCyclesRiderName,
    level: LightCyclesBotLevel
  ) => {
    const index = LIGHT_CYCLES_RIDER_NAMES.indexOf(rider);
    const side = LIGHT_CYCLES_SIDES[index]!;
    // In practice every rider but the person's is a bot already; a game
    // session with people is asked for one, which it refuses.
    if (!lightCyclesLineup(s).practice)
      await operateGameSessionControls(s, actor, { operation: 'bot', side });
    // The bot's levels are on its own card in the set-up.
    const button = `play-bots-${side}-difficulty-${level}`;
    if (
      await openGameSessionPlace(s, actor, `play-bots-${side}-choices`, button)
    ) {
      // The level the bot already plays at is chosen: there is nothing to send.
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
    // The scenario now knows a bot rides it, when the choice was taken.
    if ((await readGameSessionRefusal(s, actor)) === '') {
      const lineup = lightCyclesLineup(s);
      const seats = [...lineup.seats];
      seats[index] = { bot: level };
      rememberLineup(s, { ...lineup, seats });
    }
  },
});

/** What `actor` was last told was refused: the product's reason, `''` for none. */
export async function refusalTold(
  s: ProductHarness,
  actor: string
): Promise<string> {
  return (await readGameSessionRefusal(s, actor)) ?? '';
}
