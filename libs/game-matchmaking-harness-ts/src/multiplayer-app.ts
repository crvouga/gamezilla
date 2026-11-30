import { ensureActor, scenarioAction } from '@libs/harness-ts/actor-ui';
import { bringToFront } from '@libs/harness-ts/observations';

export const closeMultiplayerApp = scenarioAction({
  name: 'closeMultiplayerApp',
  act: async (s, actor: string) => {
    await s.runtime.restartActor(actor);
    const remaining = s.actors.keys().next().value;
    if (remaining !== undefined) await bringToFront(s, remaining);
  },
});

export const reopenMultiplayerApp = scenarioAction({
  name: 'reopenMultiplayerApp',
  act: async (s, actor: string) => {
    await ensureActor(s, actor);
    await s.session.waitForIdle();
  },
});
