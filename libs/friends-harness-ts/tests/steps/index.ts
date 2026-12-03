import '@libs/account-privacy-harness-ts/privacy.steps';

import '@libs/harness-ts/platform';
import '@libs/harness-ts/sounds.steps';
import '@libs/profile-harness-ts/profile.steps';
import '@libs/billing-harness-ts/access.steps';

import { useHarnessWorld } from '@libs/harness-ts/spec-world';
import { openHarness } from '../open-friends-harness';

const modules = new Bun.Glob('**/*.steps.ts').scanSync(import.meta.dir);
for (const file of [...modules].sort()) await import(`./${file}`);

const exported = new Bun.Glob('../../src/*.steps.ts').scanSync(import.meta.dir);
for (const file of [...exported].sort()) await import(`./${file}`);

useHarnessWorld(openHarness, (w) => ({
  beforeAccountDeletion: async (actor: Actor) => {
    await prepareNamedFriend(w.s, actor);
    await prepareNamedFriend(w.s, 'bob');
    await w.s.apply(prepareOldDevice, actor);
    if (await w.s.read(pendingRequestStored, actor, 'bob'))
      await w.s.apply(keepShownRequest, 'bob', actor);
  },
}));

import { prepareOldDevice } from '@libs/friends-harness-ts/deleted-device';
import { keepShownRequest } from '@libs/friends-harness-ts/privacy-actions';
import { pendingRequestStored } from '@libs/friends-harness-ts/relationship-reads';
import { prepareNamedFriend } from '@libs/friends-harness-ts/setup-friend-request';
import type { Actor } from '@libs/harness-ts/parameter-types';
