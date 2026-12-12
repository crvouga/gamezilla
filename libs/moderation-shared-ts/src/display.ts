import type { DisplayText } from '@pkgs/moderation-shared-ts/moderator';

import { moderationAlias } from './alias';
import type { AppModeration, ContentKind } from './policy';
import { storedText, type UserWritten } from './user-written';

type Stored<K extends ContentKind> = UserWritten<K> | string | null | undefined;

export function displayUsername(
  moderation: AppModeration,
  username: Stored<'username'>,
  profileId: string
): DisplayText {
  return moderation.display('username', storedText(username) ?? '', {
    id: profileId,
  });
}

export function usernameLabel(
  moderation: AppModeration,
  username: Stored<'username'>,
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
  username: Stored<'username'>,
  profileId: string
): string {
  return usernameLabel(moderation, username, profileId, { withAt: false });
}

export function standInName(profileId: string): string {
  return moderationAlias(profileId);
}

function hiddenWhenMasked<K extends ContentKind>(
  moderation: AppModeration,
  kind: K,
  stored: Stored<K>,
  subjectId: string
): string | null {
  const text = storedText(stored);
  if (text === null || text.length === 0) return null;
  return moderation.display(kind, text, { id: subjectId }).text;
}

export function spaceTitleText(
  moderation: AppModeration,
  title: Stored<'spaceTitle'>,
  spaceId: string
): string | null {
  return hiddenWhenMasked(moderation, 'spaceTitle', title, spaceId);
}

export function placeText(
  moderation: AppModeration,
  place: Stored<'placeName'>,
  ownerId: string
): string | null {
  return hiddenWhenMasked(moderation, 'placeName', place, ownerId);
}

export function puzzleTitleText(
  moderation: AppModeration,
  title: Stored<'puzzleTitle'>,
  contentId: string
): string | null {
  return hiddenWhenMasked(moderation, 'puzzleTitle', title, contentId);
}

export function puzzleDescriptionText(
  moderation: AppModeration,
  description: Stored<'puzzleDescription'>,
  contentId: string
): string | null {
  return hiddenWhenMasked(
    moderation,
    'puzzleDescription',
    description,
    contentId
  );
}
