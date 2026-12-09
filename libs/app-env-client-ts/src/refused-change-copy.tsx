import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useRefusedPublicationCopy } from './refused-publication-copy';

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

export type RefusedChangeCopy = {
  readonly title: (mutationName: string | null, code: string) => string;
  readonly detail: (code: string, meta: string | null) => string;
};

export function useRefusedChangeCopy(): RefusedChangeCopy {
  const { t } = useLingui();
  const publicationDetail = useRefusedPublicationCopy();
  const whatWasNotSaved = (name: string): string | undefined => {
    const copy: Readonly<Record<RefusedChangeToldInContext, () => string>> = {
      renameSpace: () => t`Your space wasn't renamed`,
      stopSpace: () => t`Your space wasn't stopped`,
      leaveSpace: () => t`You didn't leave the space`,
      startSpace: () => t`Your new space wasn't started`,
      addSpaceUser: () => t`That person wasn't added to the space`,
      removeSpaceUser: () => t`That person wasn't removed from the space`,
      blockUser: () => t`That person wasn't blocked`,
      unblockUser: () => t`That person wasn't unblocked`,
      removeFriend: () => t`That friend wasn't removed`,
      cancelFriendRequest: () => t`Your friend request wasn't cancelled`,
      declineFriendRequest: () => t`That friend request wasn't declined`,
      patchAvatar: () => t`Your avatar change wasn't saved`,
      savePuzzleFeedSettings: () => t`Your puzzle settings weren't saved`,
      publishPuzzleContent: () => t`Publication did not go ahead`,
    };
    return isRefusedChangeToldInContext(name) ? copy[name]() : undefined;
  };
  return {
    title: (mutationName, code) =>
      code === 'SPACE_NOT_FOUND'
        ? t`That space could not be found`
        : ((mutationName === null
            ? undefined
            : whatWasNotSaved(mutationName)) ?? t`A change wasn't saved`),
    detail: (code, meta) => {
      const publication = publicationDetail(code, meta);
      if (publication !== undefined) return publication;
      if (code === 'SPACE_NOT_FOUND')
        return t`This request could not be applied. Dismiss this notice and choose another space from the lobby.`;
      if (code === 'SPACE_TITLE_NOT_ALLOWED')
        return t`That space name is not allowed. The change was undone.`;
      if (code === 'SPACE_TAKEN')
        return t`That space belongs to the account you used before signing in, so it can't be created again here. Dismiss this notice and start a new space.`;
      return t`This request was not saved. Check the current details before trying again.`;
    },
  };
}
