import { funEmoji } from '@dicebear/collection';
import { createAvatar } from '@dicebear/core';
import type { GlobalMenuIdentity } from '@libs/app-env-client-ts/global-menu-identity-context';
import { Avatar } from '@pkgs/ui-root-client-ts/avatar';
import type { JSX } from '@solidjs/web';

export function storyAccountFace(size: number): JSX.Element {
  const svg = createAvatar(funEmoji, {
    seed: '5a1e0000-0000-4000-8000-000000000001',
    size,
    mouth: ['cute'],
    eyes: ['plain'],
    randomizeIds: true,
  }).toString();
  return <Avatar size={size} background="surface" svg={svg} />;
}

export const STORY_SIGNED_IN_IDENTITY: GlobalMenuIdentity = {
  usernameLabel: '@avery',
  email: 'avery@example.test',
  avatar: storyAccountFace,
};
