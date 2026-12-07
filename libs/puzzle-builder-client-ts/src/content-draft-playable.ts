import type { PuzzleContentClient } from '@libs/puzzle-draft-client-ts/puzzle-content-client';

export type DraftPlayableClient = {
  readonly authoring?: {
    readonly readable?: ((definition: string) => boolean) | undefined;
  };
  readonly Preview?: PuzzleContentClient['Preview'];
};

export function contentDraftPlayable(
  client: DraftPlayableClient,
  definition: string
): boolean {
  return client.authoring?.readable?.(definition) !== false;
}

export function contentDraftPreviewable(
  client: DraftPlayableClient,
  definition: string
): boolean {
  if (client.Preview !== undefined) return true;
  return contentDraftPlayable(client, definition);
}
