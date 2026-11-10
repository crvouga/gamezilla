import type { ContentKind } from '@libs/game-puzzle-shared-ts/content-types';
import type { PuzzleContentClient } from './puzzle-content-client';

/**
 * Whether the builder may show a draft in Preview: `false` only for a
 * puzzle draft whose board the game says it cannot read (its authoring
 * `readable()`). A pack's definition is a list of puzzles, not a board,
 * so a pack is never asked.
 */
export function contentDraftReadable(
  client: PuzzleContentClient,
  kind: ContentKind,
  definition: string
): boolean {
  if (kind !== 'puzzle') return true;
  return client.authoring?.readable?.(definition) !== false;
}

/**
 * Whether the builder may treat a draft as playable: `false` for a puzzle
 * draft the game cannot read, or reads but cannot play (its authoring
 * `playable()`). A pack is never asked.
 */
export function contentDraftPlayable(
  client: PuzzleContentClient,
  kind: ContentKind,
  definition: string
): boolean {
  if (!contentDraftReadable(client, kind, definition)) return false;
  if (kind !== 'puzzle') return true;
  return client.authoring?.playable?.(definition) !== false;
}
