import type { GameSessionChoice } from '@libs/game-session-shared-ts/game-session-choice';
import { actorUi, scenarioAction } from '@libs/harness-ts/actor-ui';
import { bringToFront } from '@libs/harness-ts/observations';
import { readSpaceLink } from '@libs/spaces-harness-ts/spaces-ui-reads';
import { waitGameSessionChoice } from './game-session-ui';

export const raceGameSessionChoices = scenarioAction({
  name: 'raceGameSessionChoices',
  act: async (
    s,
    args: {
      spaceId: string;
      choices: readonly { actor: string; choice: GameSessionChoice }[];
    }
  ) => {
    const requests = new Map<string, string>();
    const prepared = [];
    for (const { actor, choice } of args.choices) {
      const raw = JSON.stringify(choice);
      const prior = requests.get(actor);
      if (prior !== undefined && prior !== raw)
        throw new Error('one device cannot prepare two different choices');
      const ui = await actorUi(s, actor);
      await bringToFront(s, actor);
      if (!(await readSpaceLink(s, actor))?.endsWith(`/space/${args.spaceId}`))
        throw new Error(`${actor} is not viewing the racing game space`);
      await ui.get('game-session-command-input').clear();
      await ui.get('game-session-command-input').input(raw);
      requests.set(actor, raw);
      prepared.push({ actor, raw, ui });
    }
    for (const { actor, ui } of prepared) {
      await bringToFront(s, actor);
      await ui.get('game-session-command-send').key('enter');
    }
    for (const { actor, raw } of prepared)
      await waitGameSessionChoice(s, actor, raw);
    await s.session.advanceTime(0);
  },
});
