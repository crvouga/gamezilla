import type { DisplayText } from '@pkgs/moderation-shared-ts/moderator';

import { moderationAlias } from './alias';
import type { AppModeration } from './policy';

export function displayUsername(
  moderation: AppModeration,
  username: string | null | undefined,
  profileId: string
): DisplayText {
  return moderation.display('username', username ?? '', { id: profileId });
}

export function usernameLabel(
  moderation: AppModeration,
  username: string | null | undefined,
  profileId: string,
  options: { readonly withAt?: boolean | undefined } = {}
): string {
  const shown = displayUsername(moderation, username, profileId);
  const text = shown.text ?? '';
  if (text.length === 0 || shown.masked) return text;
  return options.withAt === false ? text : `@${text}`;
}

export function usernameText(
  moderation: AppModeration,
  username: string | null | undefined,
  profileId: string
): string {
  return usernameLabel(moderation, username, profileId, { withAt: false });
}

export function standInName(profileId: string): string {
  return moderationAlias(profileId);
}

export function spaceTitleText(
  moderation: AppModeration,
  title: string | null | undefined,
  spaceId: string
): string | null {
  if (title === null || title === undefined || title.length === 0) return null;
  return moderation.display('spaceTitle', title, { id: spaceId }).text;
}
