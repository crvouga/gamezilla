export const REFUSED_CHANGES_TOLD_IN_CONTEXT = [
  'renameSpace',
  'stopSpace',
  'leaveSpace',
  'startSpace',
  'addSpaceUser',
  'removeSpaceUser',
  'blockUser',
  'unblockUser',
  'removeFriend',
  'cancelFriendRequest',
  'declineFriendRequest',
  'patchAvatar',
  'savePuzzleFeedSettings',
  'publishPuzzleContent',
] as const;

export type RefusedChangeToldInContext =
  (typeof REFUSED_CHANGES_TOLD_IN_CONTEXT)[number];

const TOLD_IN_CONTEXT: ReadonlySet<string> = new Set(
  REFUSED_CHANGES_TOLD_IN_CONTEXT
);

export function isRefusedChangeToldInContext(
  name: string | null
): name is RefusedChangeToldInContext {
  return name !== null && TOLD_IN_CONTEXT.has(name);
}
