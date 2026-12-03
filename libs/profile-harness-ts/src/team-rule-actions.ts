import { scenarioAction } from '@libs/harness-ts/actor-ui';

export const stopAllowingUsername = scenarioAction({
  name: 'stopAllowingUsername',
  act: async (s, username: string) => {
    s.harness.teamRules.stopAllowing('username', username);
    await s.session.waitForIdle();
  },
});

export const startAllowingUsername = scenarioAction({
  name: 'startAllowingUsername',
  act: async (s, username: string) => {
    s.harness.teamRules.startAllowing('username', username);
    await s.session.waitForIdle();
  },
});
