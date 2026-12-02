import {
  displayUsername,
  usernameLabel,
} from '@libs/moderation-shared-ts/display';
import type { AppModeration } from '@libs/moderation-shared-ts/policy';
import type { Notification } from '@libs/notifications-shared-ts/notification';

type UsernameSnapshot = {
  readonly raw: string;
  readonly label: string;
};

const USERNAME_KEY_SUFFIX = 'Username';
const HANDLE_CHAR = /[\p{L}\p{N}_.-]/u;

function maskedUsernames(
  moderation: AppModeration,
  payload: Notification['payload']
): readonly UsernameSnapshot[] {
  const out: UsernameSnapshot[] = [];
  for (const [key, raw] of Object.entries(payload)) {
    if (!key.endsWith(USERNAME_KEY_SUFFIX)) continue;
    if (typeof raw !== 'string' || raw.length === 0) continue;
    const role = key.slice(0, -USERNAME_KEY_SUFFIX.length);
    const userId = payload[`${role}UserId`];
    if (typeof userId !== 'string' || userId.length === 0) continue;
    if (!displayUsername(moderation, raw, userId).masked) continue;
    out.push({ raw, label: usernameLabel(moderation, raw, userId) });
  }
  return out;
}

/** A handle is whole when no handle character follows it in the text. */
function endsWholeHandle(following: string): boolean {
  const next = following.charAt(0);
  return next.length === 0 || !HANDLE_CHAR.test(next);
}

function replaceHandle(text: string, snapshot: UsernameSnapshot): string {
  const handle = `@${snapshot.raw}`;
  // Splitting on the handle finds the same non-overlapping occurrences, left
  // to right, that an indexOf scan would; each piece after the first starts
  // right after one occurrence, so its first character decides "whole".
  const [head = '', ...pieces] = text.split(handle);
  return pieces.reduce(
    (result, piece) =>
      result + (endsWholeHandle(piece) ? snapshot.label : handle) + piece,
    head
  );
}

function moderateText(
  text: string,
  snapshots: readonly UsernameSnapshot[]
): string {
  return snapshots.reduce(replaceHandle, text);
}

export function displayNotification(
  moderation: AppModeration,
  interaction: Notification
): Notification {
  const snapshots = maskedUsernames(moderation, interaction.payload);
  if (snapshots.length === 0) return interaction;
  return {
    ...interaction,
    title: moderateText(interaction.title, snapshots),
    ...(interaction.subtitle !== undefined
      ? { subtitle: moderateText(interaction.subtitle, snapshots) }
      : {}),
    ...(interaction.body !== undefined
      ? { body: moderateText(interaction.body, snapshots) }
      : {}),
    ...(interaction.avatar !== undefined
      ? {
          avatar: {
            ...interaction.avatar,
            fallbackLabel: moderateText(
              interaction.avatar.fallbackLabel,
              snapshots
            ),
          },
        }
      : {}),
  };
}
