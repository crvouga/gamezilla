import {
  puzzleDescriptionText,
  puzzleTitleText,
} from '@libs/moderation-shared-ts/display';
import type { UserWritten } from '@libs/moderation-shared-ts/user-written';

import { useModeration } from './moderation-context';

export type TitledContent = {
  readonly id: string;
  readonly title: UserWritten<'puzzleTitle'>;
};

export type DescribedContent = {
  readonly id: string;
  readonly description: UserWritten<'puzzleDescription'>;
};

export type ContentText = {
  readonly title: (content: TitledContent | undefined) => string;
  readonly description: (content: DescribedContent | undefined) => string;
};

export function useContentText(): ContentText {
  const moderation = useModeration();
  return {
    title: (content) =>
      content === undefined
        ? ''
        : (puzzleTitleText(moderation(), content.title, content.id) ?? ''),
    description: (content) =>
      content === undefined
        ? ''
        : (puzzleDescriptionText(
            moderation(),
            content.description,
            content.id
          ) ?? ''),
  };
}
