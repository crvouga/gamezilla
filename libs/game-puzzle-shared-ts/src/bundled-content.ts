import type {
  BundledPuzzle,
  BundledPuzzlePack,
  PuzzleContent,
} from '@pkgs/turn-game-shared-ts/puzzle-content';
import type { ContentDocument, ContentRevision } from './content-types';

/**
 * Editions the platform publishes for a game are published by no person. The
 * pack seeder writes them to the database; the sync engine delivers them like
 * any other published edition, and nothing in a client bundle carries them.
 */
export const BUNDLED_OWNER_ID = 'bundled';
const PREFIX = 'bundled:';

/** FNV-1a: any change to a shipped edition gives it another identity. */
function fingerprint(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

type Shipped = {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly difficulty: string;
  readonly definition: string;
};

function editionOf(
  gameId: string,
  game: Pick<PuzzleContent, 'rulesVersion'>,
  kind: 'puzzle' | 'pack',
  shipped: Shipped
): { document: ContentDocument; revision: ContentRevision } {
  const documentId = `${PREFIX}${gameId}:${shipped.id}`;
  const revisionId = `${documentId}:${fingerprint(
    JSON.stringify([shipped, game.rulesVersion])
  )}`;
  return {
    document: {
      id: documentId,
      owner_id: BUNDLED_OWNER_ID,
      game_id: gameId,
      kind,
      working_draft_id: null,
      published_revision_id: revisionId,
      publication_count: 1,
      status: 'published',
      published_at: null,
      deleted_at: null,
    },
    revision: {
      id: revisionId,
      document_id: documentId,
      owner_id: BUNDLED_OWNER_ID,
      game_id: gameId,
      kind,
      edition: 1,
      title: shipped.title,
      description: shipped.description,
      difficulty: shipped.difficulty,
      definition: shipped.definition,
      rules_version: game.rulesVersion,
      deleted_at: null,
    },
  };
}

function packEditions(
  gameId: string,
  game: Pick<PuzzleContent, 'rulesVersion'>,
  pack: BundledPuzzlePack
) {
  const puzzles = pack.puzzles.map((puzzle: BundledPuzzle) =>
    editionOf(gameId, game, 'puzzle', puzzle)
  );
  const definition = JSON.stringify({
    items: puzzles.map((entry) => ({
      puzzleId: entry.document.id,
      revisionId: entry.revision.id,
    })),
  });
  return [
    editionOf(gameId, game, 'pack', {
      ...pack,
      difficulty: '',
      definition,
    }),
    ...puzzles,
  ];
}

export type PlatformEditions = {
  readonly documents: readonly ContentDocument[];
  readonly revisions: readonly ContentRevision[];
};

/**
 * Every document and revision of a game's platform packs, with the identities
 * a shipped edition has always had: any change to an edition, or to the
 * game's rules version, gives it another revision id.
 */
export function platformEditions(
  gameId: string,
  game: Pick<PuzzleContent, 'rulesVersion'>,
  packs: readonly BundledPuzzlePack[]
): PlatformEditions {
  const editions = packs.flatMap((pack) => packEditions(gameId, game, pack));
  return {
    documents: editions.map((entry) => entry.document),
    revisions: editions.map((entry) => entry.revision),
  };
}

/** Whether an id names a platform edition rather than a person's content. */
export function isBundledContent(id: string): boolean {
  return id.startsWith(PREFIX);
}
