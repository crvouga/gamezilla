import type { AttemptLibrary } from '@libs/game-puzzle-shared-ts/attempt-library';
import { isBundledContent } from '@libs/game-puzzle-shared-ts/bundled-content';
import {
  type ContentLibrary,
  discoverContent,
} from '@libs/game-puzzle-shared-ts/content-library';
import type { ContentRevision } from '@libs/game-puzzle-shared-ts/content-types';
import { packProgress } from '@libs/game-puzzle-shared-ts/pack-progress';

/** The packs the game ships with, in the order they were published. */
export function shippedPacks(
  content: ContentLibrary,
  gameId: string
): readonly ContentRevision[] {
  const publishedAt = new Map(
    content.documents.map((doc) => [doc.id, doc.published_at ?? ''])
  );
  return discoverContent(content, gameId)
    .filter(
      (edition) => edition.kind === 'pack' && isBundledContent(edition.id)
    )
    .sort(
      (a, b) =>
        (publishedAt.get(a.document_id) ?? '').localeCompare(
          publishedAt.get(b.document_id) ?? ''
        ) || a.id.localeCompare(b.id)
    );
}

/**
 * The pack to play once `packRevisionId` is done: the first unfinished one
 * after it, else the first unfinished one before it; null when every pack
 * the game ships is finished.
 */
export function nextPackAfter(args: {
  readonly content: ContentLibrary;
  readonly play: AttemptLibrary;
  readonly gameId: string;
  readonly packRevisionId: string;
}): ContentRevision | null {
  const packs = shippedPacks(args.content, args.gameId);
  const at = packs.findIndex((pack) => pack.id === args.packRevisionId);
  const after = [...packs.slice(at + 1), ...packs.slice(0, Math.max(at, 0))];
  return (
    after.find((pack) => {
      const progress = packProgress({
        content: args.content,
        play: args.play,
        packRevisionId: pack.id,
      });
      return progress !== null && progress.total > 0 && !progress.complete;
    }) ?? null
  );
}
