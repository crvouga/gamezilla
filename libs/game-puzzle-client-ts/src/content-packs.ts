import type { AttemptLibrary } from '@libs/game-puzzle-shared-ts/attempt-library';
import { isBundledContent } from '@libs/game-puzzle-shared-ts/bundled-content';
import {
  type ContentLibrary,
  discoverContent,
} from '@libs/game-puzzle-shared-ts/content-library';
import type { ContentRevision } from '@libs/game-puzzle-shared-ts/content-types';
import { packProgress } from '@libs/game-puzzle-shared-ts/pack-progress';

function byCodeUnit(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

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
        byCodeUnit(
          publishedAt.get(a.document_id) ?? '',
          publishedAt.get(b.document_id) ?? ''
        ) || byCodeUnit(a.id, b.id)
    );
}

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
