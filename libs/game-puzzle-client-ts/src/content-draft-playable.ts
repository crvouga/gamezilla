import type { ContentKind } from '@libs/game-puzzle-shared-ts/content-types';
import type { PuzzleContentClient } from './puzzle-content-client';

export function contentDraftPlayable(
  client: PuzzleContentClient,
  kind: ContentKind,
  definition: string
): boolean {
  if (kind !== 'puzzle') return true;
  return client.authoring?.readable?.(definition) !== false;
}

export function contentDraftPreviewable(
  client: PuzzleContentClient,
  kind: ContentKind,
  definition: string
): boolean {
  if (client.Preview !== undefined) return true;
  return contentDraftPlayable(client, kind, definition);
}
