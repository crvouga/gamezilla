import type { ContentKind } from '@libs/game-puzzle-shared-ts/content-types';
import type { PuzzleContentClient } from './puzzle-content-client';

export type DraftPlayableClient = {
  readonly authoring?: {
    readonly readable?: ((definition: string) => boolean) | undefined;
  };
  readonly Preview?: PuzzleContentClient['Preview'];
};

export function contentDraftPlayable(
  client: DraftPlayableClient,
  kind: ContentKind,
  definition: string
): boolean {
  if (kind !== 'puzzle') return true;
  return client.authoring?.readable?.(definition) !== false;
}

export function contentDraftPreviewable(
  client: DraftPlayableClient,
  kind: ContentKind,
  definition: string
): boolean {
  if (client.Preview !== undefined) return true;
  return contentDraftPlayable(client, kind, definition);
}
