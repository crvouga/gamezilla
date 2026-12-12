import type { ContentAttempt } from '@libs/game-puzzle-shared-ts/attempt-types';
import type {
  ContentBody,
  ContentDraft,
  ContentRevision,
} from '@libs/game-puzzle-shared-ts/content-types';
import { packProgress } from '@libs/game-puzzle-shared-ts/pack-progress';
import {
  type ContentText,
  useContentText,
} from '@libs/moderation-client-ts/use-content-text';
import type { ContentGame } from '@libs/puzzle-draft-client-ts/game-context';
import type { useContentLibraryState } from '@libs/puzzle-draft-client-ts/library-context';
import type {
  AttemptFigure,
  ContentAttemptPack,
  ContentAttemptSummary,
} from './puzzle-pack-stage-screen-view';

export function summaryOf(
  attempt: Pick<ContentAttempt, 'id' | 'source_id' | 'pack_revision_id'>,
  source: ContentDraft | ContentRevision | undefined,
  text: ContentText
): ContentAttemptSummary {
  return {
    id: attempt.id,
    sourceId: attempt.source_id,
    packRevisionId: attempt.pack_revision_id,
    title: text.title(source),
    difficulty: source?.difficulty ?? '',
    description: text.description(source),
  };
}

export function packPlace(
  attempt: Pick<ContentAttempt, 'source_id' | 'pack_revision_id'>,
  data: ReturnType<typeof useContentLibraryState>,
  text: ContentText
): ContentAttemptPack | null {
  const id = attempt.pack_revision_id;
  if (id === null) return null;
  const pack = data.content().revisions.find((entry) => entry.id === id);
  const progress = packProgress({
    content: data.content(),
    play: data.play(),
    packRevisionId: id,
  });
  const index =
    progress?.items.findIndex(
      (item) => item.revisionId === attempt.source_id
    ) ?? -1;
  if (pack === undefined || progress === null || index < 0) return null;
  return {
    title: text.title(pack),
    position: index + 1,
    total: progress.total,
  };
}

export function useAttemptHeading(
  props: {
    attempt: ContentAttempt;
    source: ContentDraft | ContentRevision;
  },
  data: ReturnType<typeof useContentLibraryState>
) {
  const text = useContentText();
  return {
    get attempt() {
      return summaryOf(props.attempt, props.source, text);
    },
    get pack() {
      return packPlace(props.attempt, data, text);
    },
  };
}

export function readable(
  game: ContentGame,
  source: Pick<ContentBody, 'definition'>
): boolean {
  return game.content.rules.validateDefinition(source.definition).valid;
}

export function attemptFigures(
  game: ContentGame,
  definition: string,
  state: string | undefined
): AttemptFigure[] {
  if (state === undefined) return [];
  const values = game.content.statistics?.(definition, state) ?? {};
  return Object.entries(game.client.frame.stats).flatMap(([key, label]) => {
    const value = values[key];
    return value === undefined
      ? []
      : [{ key, label: label(), value: String(value) }];
  });
}

export function savedCompletion(
  data: ReturnType<typeof useContentLibraryState>,
  attempt: ContentAttempt
): boolean {
  return data
    .play()
    .completions.some(
      (completion) => completion.puzzle_revision_id === attempt.source_id
    );
}
