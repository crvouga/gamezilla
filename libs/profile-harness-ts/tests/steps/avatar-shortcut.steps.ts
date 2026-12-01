import { expect } from 'bun:test';
import { Then, When } from '@libs/harness-ts/define';
import type { Actor } from '@libs/harness-ts/parameter-types';
import {
  leaveAvatarEditor,
  openProfileAvatarShortcut,
} from '@libs/profile-harness-ts/profile-actions';
import { profileAddress } from '@libs/profile-harness-ts/profile-direct-open';

When(
  '{actor} opens the avatar shortcut on their profile',
  async (w, actor: Actor) => {
    await w.s.apply(openProfileAvatarShortcut, actor);
  }
);
When(
  '{actor} closes the avatar editor without a change',
  async (w, actor: Actor) => {
    await w.s.apply(leaveAvatarEditor, actor, 'profile');
  }
);
Then('{actor} is back on their own profile', async (w, actor: Actor) => {
  expect(await w.s.read(profileAddress, actor)).toBe('/profile');
});
