import { actorUi, pollUntil, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { bringToFront } from '@libs/harness-ts/observations';
import { onMultiplayerPlace } from './multiplayer-places';

/** The copy controls a matched game's screen offers once it is over with a result. */
const COPY_CONTROLS = {
  'game record': 'multiplayer-copy-game-record',
  'final position': 'multiplayer-copy-final-position',
} as const;

export type MultiplayerCopy = keyof typeof COPY_CONTROLS;

function clipboardOf(s: ProductHarness, actorId: string) {
  const actor = s.actors.get(actorId);
  if (actor === undefined)
    throw new Error(`Missing clipboard device: ${actorId}`);
  return actor.device;
}

/** Open an available record and restore the place the person was reading. */
async function withGameRecord<T>(
  s: ProductHarness,
  actor: string,
  use: () => Promise<T>
): Promise<T> {
  const ui = await actorUi(s, actor);
  return onMultiplayerPlace(s, actor, 'moves', async () => {
    const open = ui.get('multiplayer-open-record');
    if (
      !(await open.isVisible()) ||
      (await open.attribute('aria-expanded')) === 'true'
    )
      return use();
    await open.tap();
    try {
      return await use();
    } finally {
      await ui.key('escape');
    }
  });
}

/** What a person's matched-game screen offers them to copy. */
export async function gameRecordOffered(
  s: ProductHarness,
  actor: string
): Promise<{ readonly gameRecord: boolean; readonly finalPosition: boolean }> {
  await bringToFront(s, actor);
  const ui = await actorUi(s, actor);
  // What a finished game offers to keep is with its moves, one row away.
  return withGameRecord(s, actor, async () => ({
    gameRecord: await ui.get(COPY_CONTROLS['game record']).isVisible(),
    finalPosition: await ui.get(COPY_CONTROLS['final position']).isVisible(),
  }));
}

/**
 * The person copies the game record or the final position the matched-game
 * screen in front of them offers, and the copy lands on their device.
 */
export const copyShownMultiplayerText = scenarioAction({
  name: 'copyShownMultiplayerText',
  act: async (s, actor: string, what: MultiplayerCopy) => {
    const clipboard = clipboardOf(s, actor);
    const before = (await clipboard.clipboardWrites()).length;
    await bringToFront(s, actor);
    const ui = await actorUi(s, actor);
    await withGameRecord(s, actor, async () => {
      await ui.get(COPY_CONTROLS[what]).tap();
      await pollUntil(
        s,
        async () =>
          (await clipboard.clipboardWrites()).length > before ? true : null,
        { maxMs: 5000, stepMs: 1, description: `copying the ${what}` }
      );
    });
  },
});

/** What the person last copied on this device; null before anything was. */
export async function copiedMultiplayerText(
  s: ProductHarness,
  actor: string
): Promise<string | null> {
  return (await clipboardOf(s, actor).clipboardWrites()).at(-1) ?? null;
}
